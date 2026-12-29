const walletDemo = `wallet,amount,timestamp
SIM_W01,900000,2026-11-25 13:17:00
SIM_W02,286200,2026-11-25 14:05:00
SIM_W03,1123456,2026-11-25 17:30:00`;
function groups(data) {
  const links = new Map();
  for (const x of data.rows.filter((x) => x.score >= 70)) {
    for (const [u, v] of [
      [x.a, x.b],
      [x.b, x.a],
    ]) {
      if (!links.has(u)) links.set(u, new Set());
      links.get(u).add(v);
    }
  }
  const seen = new Set(),
    result = [];
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const members = new Set([start]);
    for (const u of members) {
      seen.add(u);
      for (const v of links.get(u)) members.add(v);
    }
    const rows = data.rank.filter((o) => o.score >= 70 && members.has(o.a));
    result.push({ members: [...members], rows });
  }
  return result.sort((a, b) => b.rows.length - a.rows.length);
}
function community(i = 0) {
  const cs = groups(d),
    c = cs[i];
  $("left").innerHTML =
    '<div class="pad"><h2>Группы счетов · ' +
    cs.length +
    '</h2><p class="muted">Соединяем счета по переводам с риском от 70 в любом направлении. Связь между счетами сама по себе не означает сговор.</p>' +
    cs
      .map(
        (v, n) =>
          `<button class="route ${i === n ? "active" : ""}" onclick="community(${n})"><b>Группа ${n + 1}</b> · счетов ${v.members.length} · переводов ${v.rows.length}<br><small>${v.members.slice(0, 5).join(" · ")}${v.members.length > 5 ? " …" : ""}</small></button>`,
      )
      .join("") +
    "</div>";
  $("right").innerHTML = c
    ? `<h2>Группа ${i + 1}</h2><p>Оборот по переводам · ${money(c.rows.reduce((s, x) => s + x.m, 0))}</p><p class="muted">Выберите счёт для просмотра связей</p>` +
      c.members
        .map(
          (id) =>
            `<button class="route" onclick="openGraph('${id}',-1)">${id} · ${badge(d.accounts.get(id).score)}</button>`,
        )
        .join("")
    : "Нет переводов с риском от 70.";
}
function auxCSV(raw, keys) {
  const lines = raw.trim().split(/\r?\n/),
    sep = lines[0].includes(";") ? ";" : ",";
  const split = (l) =>
    l.split(sep).map((v) => v.trim().replace(/^"(.*)"$/, "$1"));
  const cols = split(lines.shift());
  if (
    !lines.length ||
    keys.some((k) => !cols.includes(k)) ||
    new Set(cols).size !== cols.length
  )
    throw Error("Нужны заголовки " + keys.join(", ") + " и записи.");
  return lines.map((l, i) => {
    const row = split(l);
    if (row.length !== cols.length) throw Error("Проверьте строку " + (i + 2));
    return keys.map((k) => row[cols.indexOf(k)]);
  });
}
function metrics(data, raw) {
  const labels = new Map();
  for (const [id, v] of auxCSV(raw, ["transaction_id", "label"])) {
    if (!/^[01]$/.test(v) || labels.has(id))
      throw Error("Одна метка 0 или 1 для каждого ID.");
    labels.set(id, +v);
  }
  if (
    labels.size !== data.rows.length ||
    data.rows.some((o) => !labels.has(o.id))
  )
    throw Error("Набор ID не совпадает с загруженными операциями.");
  const out = { TP: [], FP: [], FN: [], TN: [] };
  for (const o of data.rows)
    out[
      o.score >= 70
        ? labels.get(o.id)
          ? "TP"
          : "FP"
        : labels.get(o.id)
          ? "FN"
          : "TN"
    ].push(o.id);
  return out;
}
function matches(data, raw) {
  const list = [];
  for (const [id, m, t] of auxCSV(raw, ["wallet", "amount", "timestamp"])) {
    const time = Date.parse(t.replace(" ", "T") + "Z");
    if (
      !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      !/^\d+(\.\d{1,2})?$/.test(m) ||
      +m <= 0 ||
      !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 19) !== t.replace(" ", "T")
    )
      throw Error("Проверьте кошелёк, сумму и время.");
    for (const x of data.rows)
      if (time >= x.t && time - x.t <= 600000 && x.m === +m)
        list.push({ id, x, t });
  }
  return list;
}
function checks() {
  $("left").innerHTML =
    `<div class="pad"><h2>Учебные кошельки</h2><p>Сопоставляем сумму в тенге и время. Ищем совпадение с банковским переводом за предыдущие 10 минут. Кандидат на связь — получатель.</p><small>CSV · wallet,amount,timestamp · ГГГГ-ММ-ДД ЧЧ:ММ:СС</small><div class="row" style="margin:15px 0"><label>Выбрать CSV<input hidden type="file" accept=".csv" id="wallet"></label><button id="try">Учебный пример</button><button onclick="save('wallets.csv',walletDemo)">↓ Пример CSV</button></div><div id="match"></div><p class="muted">Совпадения могут быть случайными. Сверка не меняет баллы. Данные кошельков в примере вымышлены.</p></div>`;
  $("right").innerHTML =
    `<h2>Качество при пороге 70</h2><p>В файле организаторов нет разметки. Для расчёта загрузите отдельный CSV с колонками transaction_id,label. Для каждой операции укажите 1 или 0.</p><button class="wide" onclick="document.getElementById('labels').click()">Загрузить разметку</button><input type=file hidden id="labels" accept=".csv"><div id="metric"></div><h3>Как читать результаты</h3><p>Precision — доля верных тревог среди всех тревог.</p><p>Recall — доля обнаруженных случаев среди всех отмеченных в разметке.</p>`;
  function match(raw) {
    const arr = matches(d, raw);
    $("match").innerHTML =
      "<h3>Совпадения · " +
      arr.length +
      "</h3>" +
      arr
        .map(
          ({ id, x, t }) =>
            `<button class="route" onclick="findTx('${x.id}')"><b>${x.b} ⇢ ${id}</b> · ${money(x.m)}<br>${x.id} · ${x.date} → ${t.slice(11)}</button>`,
        )
        .join("");
  }
  $("try").onclick = () => match(walletDemo);
  for (const [field, target] of [
    ["wallet", "match"],
    ["labels", "metric"],
  ])
    $(field).onchange = async (e) => {
      const f = e.target.files[0],
        dest = $(target);
      if (!f) return;
      e.target.value = "";
      try {
        const raw = await f.text();
        if (!dest.isConnected) return;
        if (field === "wallet") return match(raw);
        const { TP, FP, FN, TN } = metrics(d, raw);
        const rate = (n) =>
          TP.length + n
            ? fmt((100 * TP.length) / (TP.length + n)) + "%"
            : "Нет знаменателя";
        dest.innerHTML =
          "<h3>Precision · " +
          rate(FP.length) +
          "<br>Recall · " +
          rate(FN.length) +
          "</h3><p>Верные сигналы " +
          TP.length +
          " · верные отклонения " +
          TN.length +
          "</p><p>Ложные тревоги (" +
          FP.length +
          ") " +
          FP.join(", ") +
          "</p><p>Пропуски (" +
          FN.length +
          ") " +
          FN.join(", ") +
          "</p>";
      } catch (err) {
        dest.textContent = err.message;
      }
    };
}
function explain(a) {
  const el = document.createElement("details");
  el.innerHTML =
    '<summary style="cursor:pointer;color:var(--accent);font-weight:bold;padding:10px 0">Объяснить этот счёт</summary><div class="reason"></div>';
  $("mark").after(el);
  const ids = new Set(a.all.map((o) => o.id));
  const relevant = d.paths.filter((p) => p.route.some((o) => ids.has(o.id)));
  const box = el.querySelector("div");
  box.textContent =
    "Черновик справки по правилам. Связанных счетов — " +
    a.links.size +
    ", маршрутов — " +
    relevant.length +
    ". В первую очередь проверьте " +
    a.all[0].id +
    ". " +
    a.all[0].why.join(". ") +
    ". Сверьте назначение платежа и историю получателя.";
  if (
    ["127.0.0.1", "localhost"].includes(location.hostname) &&
    location.port === "8787"
  ) {
    const btn = document.createElement("button");
    btn.textContent = "Черновик ИИ · локальная модель";
    btn.className = "wide";
    el.append(btn);
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const ops = a.all.slice(0, 3).map((o) => ({
          score: o.score,
          flags: [...o.signals.keys()],
          direction: o.a === a.id ? "out" : "in",
        }));
        const res = await fetch("/brief", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ops,
            neighbors: a.links.size,
            routes: relevant.length,
          }),
        });
        if (!res.ok) throw Error();
        const p = document.createElement("p");
        p.textContent =
          "Черновик ИИ для аналитика · " +
          ops.map((_, i) => "TX" + (i + 1) + " = " + a.all[i].id).join(", ") +
          " · " +
          (await res.json()).text;
        el.append(p);
        btn.remove();
      } catch {
        btn.textContent = "Модель недоступна · повторить";
        btn.disabled = false;
      }
    };
  }
}
if (typeof module !== "undefined")
  module.exports = { groups, matches, metrics };
