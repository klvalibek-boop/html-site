const columns =
  "transaction_id timestamp sender_account receiver_account amount channel city sender_account_age_days".split(
    " ",
  );
function parseCSV(raw) {
  const s =
    raw
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n")
      .trim() + "\n";
  const headerLine = s.split("\n")[0];
  const sep = headerLine.includes("\t")
    ? "\t"
    : headerLine.includes(";")
      ? ";"
      : ",";
  let rows = [],
    row = [],
    v = "",
    quoted = false;
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (c === '"') {
      if (quoted && s[i + 1] === '"') {
        v += c;
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === sep || c === "\n")) {
      row.push(v.trim());
      v = "";
      if (c === "\n") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else v += c;
  }
  if (quoted) throw Error("Не закрыты кавычки");
  const head = rows.shift() || [],
    missing = columns.filter((k) => !head.includes(k));
  if (missing.length) throw Error("Нет колонок — " + missing.join(", "));
  if (new Set(head).size !== head.length)
    throw Error("Названия колонок повторяются");
  if (!rows.length) throw Error("Нет операций");
  let ids = new Set();
  return rows.map((r, i) => {
    const [id, date, a, b, sum, ch, city, age] = columns.map(
      (k) => r[head.indexOf(k)] || "",
    );
    const stamp = date.replace(" ", "T"),
      t = Date.parse(stamp + "Z"),
      m = sum.replace(",", ".");
    const fail = (x) => {
      throw Error("Запись " + (i + 2) + " — " + x);
    };
    if (r.length !== head.length) fail("проверьте разделители");
    if (
      ![id, a, b].every((x) => /^[\p{L}\d_][\p{L}\d_.-]{0,63}$/u.test(x)) ||
      !city ||
      !ch
    )
      fail("проверьте ID, счета, город и канал");
    if (ids.has(id)) fail("повтор ID " + id);
    ids.add(id);
    if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 19) !== stamp)
      fail("нужна дата ГГГГ-ММ-ДД ЧЧ:ММ:СС");
    if (
      !/^\d+(\.\d{1,2})?$/.test(m) ||
      +m <= 0 ||
      !Number.isSafeInteger(Math.round(+m * 100)) ||
      !/^\d+$/.test(age)
    )
      fail("проверьте сумму и возраст счёта");
    return {
      id,
      date,
      a,
      b,
      m: +m,
      ch,
      city,
      age: +age,
      t,
      h: +stamp.slice(11, 13),
      signals: new Map(),
    };
  });
}
const level = (n) => (n >= 70 ? 2 : n >= 40 ? 1 : 0);
const fmt = (n) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });
function analyze(raw, omit = "") {
  const rows = Array.isArray(raw)
      ? raw.map((x) => ({ ...x, signals: new Map() }))
      : parseCSV(raw),
    accounts = new Map(),
    paths = [];
  const sorted = [...rows].sort((x, y) => x.t - y.t);
  function account(id) {
    if (!accounts.has(id))
      accounts.set(id, { id, in: [], out: [], all: [], links: new Set() });
    return accounts.get(id);
  }
  function flag(x, key, w, why) {
    if ((x.signals.get(key)?.w || 0) < w) x.signals.set(key, { w, why });
  }
  const pools = [];
  const minute = 60000;
  for (let x of sorted) {
    let a = account(x.a),
      b = account(x.b);
    const earlier = a.out.filter((o) => o.t < x.t);
    if (earlier.length >= 4) {
      let s = earlier.map((o) => o.m).sort((x, y) => x - y),
        k = Math.floor(s.length / 2);
      let ratio = x.m / ((s[k] + s[s.length - 1 - k]) / 2);
      if (ratio >= 4)
        flag(
          x,
          "amount",
          ratio >= 10 ? 55 : 35,
          "Сумма превышает медиану отправителя в " + fmt(ratio) + " раз",
        );
    }
    if (x.h < 6)
      flag(x, "night", 12, "Ночной перевод в " + x.date.slice(11, 16));
    if (x.age <= 7) flag(x, "age", 10, "Счёту отправителя " + x.age + " дн.");
    if (
      [50000, 100000, 200000, 500000, 1000000].some(
        (p) => x.m < p && x.m >= p * 0.995,
      )
    )
      flag(x, "limit", 30, "До круглой суммы осталось не более 0,5%");
    a.out.push(x);
    b.in.push(x);
    a.all.push(x);
    if (a !== b) b.all.push(x);
    a.links.add(b.id);
    b.links.add(a.id);
    let series = a.out.filter((o) => x.t - o.t <= 5 * minute);
    if (series.length >= 3)
      for (let o of series)
        flag(
          o,
          "burst",
          series.length >= 5 ? 72 : 42,
          series.length + " отправлений за 5 минут",
        );
    let flow = b.in.filter((o) => x.t - o.t <= 60 * minute),
      count = new Set(flow.map((o) => o.a)).size;
    if (count >= 4)
      for (let o of flow)
        flag(
          o,
          "many",
          count >= 6 ? 72 : 46,
          count + " отправителей на один счёт за час",
        );
  }
  // Match chronological transfers with similar amounts. Never link simultaneous events.
  for (let x of sorted) {
    if (x.a === x.b) continue;
    for (let y of accounts.get(x.b).out) {
      if (y.t - x.t > 60 * minute) break;
      if (
        y.t <= x.t ||
        y.b === x.a ||
        y.b === x.b ||
        y.m < x.m * 0.85 ||
        y.m > x.m * 1.01
      )
        continue;
      let dt = Math.ceil((y.t - x.t) / minute);
      let weight = dt <= 15 && y.m >= x.m * 0.95 ? 72 : 48;
      for (let o of [x, y])
        flag(
          o,
          "via",
          weight,
          x.b +
            " пересылает " +
            fmt((y.m / x.m) * 100) +
            "% за " +
            dt +
            " мин. (" +
            x.id +
            " → " +
            y.id +
            ")",
        );
      let extended = false;
      for (let z of accounts.get(y.b).out) {
        if (z.t - y.t > 60 * minute) break;
        if (
          z.t <= y.t ||
          z.b === y.b ||
          z.b === x.b ||
          z.m < y.m * 0.85 ||
          z.m > y.m * 1.01
        )
          continue;
        let loop = z.b === x.a && z.m >= x.m * 0.9;
        if (loop && omit === "cycle") continue;
        let route = [x, y, z];
        for (let o of route)
          flag(
            o,
            "route",
            loop ? 94 : 82,
            (loop ? "Возврат через два счёта" : "Два посредника подряд") +
              " за " +
              Math.ceil((z.t - x.t) / minute) +
              " мин. · " +
              route.map((r) => r.id).join(" → "),
          );
        paths.push({ route, loop });
        extended = true;
      }
      if (!extended) paths.push({ route: [x, y], loop: false });
    }
  }
  // Two independent branches leave the same source and converge within an hour.
  const branches = new Map();
  for (const x of omit === "split" ? [] : sorted) {
    if (x.a === x.b) continue;
    for (const y of accounts.get(x.b).out) {
      if (y.t - x.t > 60 * minute) break;
      if (
        y.t <= x.t ||
        y.b === x.a ||
        y.b === x.b ||
        y.m < x.m * 0.9 ||
        y.m > x.m * 1.01
      )
        continue;
      const key = x.a + ">" + y.b;
      if (!branches.has(key)) branches.set(key, []);
      const group = branches.get(key);
      for (let i = group.length - 1; i >= 0; i--) {
        const [u, v] = group[i];
        if (x.t - u.t > 15 * minute) break;
        if (x.b === u.b || Math.max(v.t, y.t) - u.t > 60 * minute || x.t >= v.t)
          continue;
        const route = [u, x, v, y].sort((a, b) => a.t - b.t);
        const why =
          "Из " +
          x.a +
          " через " +
          u.b +
          " и " +
          x.b +
          " в " +
          y.b +
          " за " +
          Math.ceil((route[3].t - u.t) / minute) +
          " мин. · " +
          route.map((o) => o.id).join(" → ");
        for (const o of route) flag(o, "route", 88, why);
        paths.push({ route, split: true, loop: false });
      }
      group.push([x, y]);
    }
  }
  // Compare within a time window, irrespective of input row order.
  for (const a of accounts.values()) {
    for (const x of a.out) {
      const recent = a.out.filter(
        (y) => y.t <= x.t && x.t - y.t <= 60 * minute,
      );
      const prev = recent.filter((y) => y.t < x.t).at(-1);
      if (
        prev &&
        omit !== "geo" &&
        prev.city !== x.city &&
        ["card", "atm"].includes(prev.ch) &&
        ["card", "atm"].includes(x.ch) &&
        x.t - prev.t <= 45 * minute
      ) {
        flag(
          x,
          "geo",
          78,
          "Карта или банкомат в разных городах за " +
            Math.ceil((x.t - prev.t) / minute) +
            " мин. · " +
            prev.id +
            " → " +
            x.id,
        );
        flag(prev, "geo", 38, "Далее операция в другом городе · " + x.id);
      }
      const night = recent.filter((y) => y.h < 6 && x.t - y.t <= 20 * minute);
      if (new Set(night.map((y) => y.b)).size >= 4)
        for (const y of night)
          flag(
            y,
            "burst",
            71,
            "Ночная серия за 20 минут, разных получателей — " +
              new Set(night.map((o) => o.b)).size,
          );
      const band = [50000, 100000, 200000, 500000, 1000000].find(
        (b) => x.m < b && x.m >= 0.98 * b,
      );
      if (band) {
        const pack = a.out.filter(
          (y) =>
            y.b === x.b &&
            y.t <= x.t &&
            x.t - y.t <= 360 * minute &&
            y.m >= band * 0.98 &&
            y.m < band,
        );
        if (pack.length >= 3)
          for (const y of pack)
            flag(
              y,
              "limit",
              83,
              "За 6 часов на " +
                x.b +
                " ушло платежей чуть ниже " +
                fmt(band) +
                " ₸ — " +
                pack.length,
            );
      }
      const batch = recent.filter(
        (y) =>
          y.ch === "web" &&
          y.h >= 8 &&
          y.h < 18 &&
          y.age >= 180 &&
          y.m >= 100000,
      );
      if (new Set(batch.map((y) => y.b)).size >= 10)
        for (const y of batch) {
          y.signals.delete("burst");
          flag(
            y,
            "batch",
            40,
            "Дневная серия на 10 и более счетов за час. Возможна массовая выплата",
          );
        }
      const incoming = a.in.filter(
        (y) => y.t < x.t && x.t - y.t <= 36 * 60 * minute && y.a !== x.b,
      );
      const total = incoming.reduce((s, y) => s + y.m, 0),
        count = new Set(incoming.map((y) => y.a)).size;
      if (
        omit !== "pool" &&
        x.age <= 30 &&
        count >= 6 &&
        x.m >= total * 0.85 &&
        x.m <= total * 1.01
      ) {
        pools.push([...incoming, x]);
        for (const y of [...incoming, x])
          flag(
            y,
            "pool",
            89,
            a.id +
              " за 36 ч получил средства от " +
              count +
              " счетов и перевёл " +
              fmt((x.m / total) * 100) +
              "% суммы · " +
              x.id,
          );
      }
      const history = a.out
        .filter((y) => y.t < x.t)
        .map((y) => y.m)
        .sort((u, v) => u - v);
      if (history.length && x.m >= 100000) {
        const mid = Math.floor(history.length / 2),
          ratio =
            x.m / ((history[mid] + history[history.length - 1 - mid]) / 2);
        if (ratio >= 10) {
          flag(
            x,
            "amount",
            55,
            "Сумма ×" +
              fmt(ratio) +
              " к медиане прошлых отправлений (" +
              history.length +
              ")",
          );
          if (!a.out.some((y) => y.t < x.t && y.b === x.b))
            flag(
              x,
              "novel",
              history.length >= 3 ? 19 : 15,
              "Первый перевод этому получателю в файле при резком росте суммы",
            );
        }
      }
    }
  }
  // Follow preserved amounts for up to five transfers. Longer gaps require closure.
  function extend(route) {
    const first = route[0],
      last = route.at(-1);
    if (route.length >= 5) return;
    for (const y of accounts.get(last.b).out) {
      if (y.t - last.t > 240 * minute) break;
      if (
        y.t <= last.t ||
        y.b === last.b ||
        y.m < last.m * 0.85 ||
        y.m > last.m * 1.01
      )
        continue;
      const next = [...route, y],
        loop = y.b === first.a;
      if (loop) {
        if (omit === "cycle") continue;
        if (
          next.length < 3 ||
          y.m < first.m * 0.9 ||
          y.t - first.t > 360 * minute
        )
          continue;
        for (const o of next)
          flag(
            o,
            "route",
            94,
            "Вернулось " +
              fmt((y.m / first.m) * 100) +
              "% за " +
              Math.ceil((y.t - first.t) / minute) +
              " мин. · " +
              next.map((o) => o.id).join(" → "),
          );
        paths.push({ route: next, loop: true });
      } else if (!route.some((o) => o.a === y.b)) {
        if (
          next.length >= 4 &&
          next.every((o, i) => !i || o.t - next[i - 1].t <= 60 * minute)
        )
          paths.push({ route: next, loop: false });
        extend(next);
      }
    }
  }
  for (const x of sorted) if (x.a !== x.b) extend([x]);
  // Reunite overlapping pairs of branches, then check the funding transfer.
  for (const p of paths.filter((p) => p.split)) {
    const source = p.route[0],
      sink = p.route.at(-1);
    const parts = branches
      .get(source.a + ">" + sink.b)
      .filter(
        ([u, v]) =>
          u.t >= source.t &&
          u.t - source.t <= 15 * minute &&
          v.t - source.t <= 60 * minute,
      );
    const chosen = new Map(
      p.route
        .slice(0, 2)
        .map((o) => [o.b, [o, p.route.find((v) => v.a === o.b)]]),
    );
    for (const [u, v] of parts)
      if (
        !chosen.has(u.b) &&
        u.t < Math.min(...[...chosen.values()].map((pair) => pair[1].t)) &&
        v.t > Math.max(...[...chosen.values()].map((pair) => pair[0].t))
      )
        chosen.set(u.b, [u, v]);
    const edges = [...chosen.values()].flat().sort((a, b) => a.t - b.t);
    const total = [...chosen.values()].reduce((s, [u]) => s + u.m, 0);
    const funding = accounts
      .get(source.a)
      .in.filter(
        (o) =>
          o.t < source.t &&
          source.t - o.t <= 60 * minute &&
          o.m >= total * 0.99 &&
          o.m <= total / 0.9 &&
          !chosen.has(o.a) &&
          o.a !== sink.b &&
          o.a !== source.a,
      )
      .at(-1);
    p.route = funding ? [funding, ...edges] : edges;
    p.hub = source.a;
    p.sink = sink.b;
    p.arms = [...chosen.keys()];
    for (const o of p.route)
      flag(
        o,
        "route",
        funding ? 93 : 89,
        "Ветвей — " +
          p.arms.length +
          " от " +
          p.hub +
          " к " +
          p.sink +
          " · распределено " +
          fmt(total) +
          " ₸" +
          (funding ? " после " + funding.id : ""),
      );
  }
  paths.sort((a, b) => b.route.length - a.route.length);
  const kept = [];
  for (const p of paths)
    if (!kept.some((q) => p.route.every((o) => q.route.includes(o))))
      kept.push(p);
  paths.splice(0, paths.length, ...kept);
  for (let x of rows) {
    if (x.signals.has("route")) x.signals.delete("via");
    let top = [...x.signals.values()].sort((a, b) => b.w - a.w).slice(0, 3);
    x.score = Math.min(
      100,
      top.reduce((s, f) => s + f.w, 0),
    );
    x.why = top.length
      ? top.map((f) => f.why + " (+" + f.w + ")")
      : ["Правила риска не сработали"];
  }
  const byRisk = (a, b) => b.score - a.score || a.id.localeCompare(b.id);
  for (let a of accounts.values()) {
    a.all.sort(byRisk);
    let x = a.all[0];
    a.score = x.score;
    a.why = x.why.map((w) => x.id + " · " + w);
  }
  paths.sort(
    (p, q) =>
      Number(!!q.split) - Number(!!p.split) ||
      Number(q.loop) - Number(p.loop) ||
      q.route.length - p.route.length ||
      byRisk(p.route[0], q.route[0]),
  );
  return {
    rows,
    rank: [...rows].sort(byRisk),
    accounts,
    list: [...accounts.values()].sort(byRisk),
    paths,
    pools,
  };
}
function results(data) {
  return (
    "transaction_id,risk_score\n" +
    data.rows.map((x) => x.id + "," + x.score).join("\n") +
    "\n"
  );
}
if (typeof module !== "undefined") module.exports = { analyze, results, level };
