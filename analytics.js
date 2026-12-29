// All derived measures are independent of the submission score.
const median = (v) => {
  if (!v.length) return null;
  let a = [...v].sort((a, b) => a - b);
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};
const total = (xs) => xs.reduce((s, x) => s + x.m, 0);
function behavior(a, x) {
  const old = a.out.filter((y) => y.t < x.t),
    day = x.date.slice(0, 10),
    days = new Map(),
    hours = Array(24).fill(0);
  for (const y of old) {
    const k = y.date.slice(0, 10);
    hours[y.h]++;
    if (k !== day) days.set(k, (days.get(k) || 0) + 1);
  }
  const before = median(old.map((y) => y.m)),
    freq = median([...days.values()]);
  const same = old.filter((y) => y.b === x.b);
  return {
    n: old.length,
    before,
    freq,
    hours,
    same: same.length,
    today: old.filter((y) => y.date.startsWith(day)).length + 1,
    ratio: before ? x.m / before : null,
    channels: old.filter((y) => y.ch === x.ch).length,
  };
}
function alternative(data, x) {
  const a = data.accounts.get(x.a),
    b = behavior(a, x),
    sign = x.signals,
    points = [],
    cautions = [];
  let discount = 0;
  if (b.same >= 2) {
    points.push(
      "С этим получателем уже было переводов — " +
        b.same +
        ". Возможен регулярный платёж.",
    );
    discount += 8;
  }
  if (b.n >= 4 && b.ratio >= 0.7 && b.ratio <= 1.3) {
    points.push("Сумма близка к прежней медиане (±30%).");
    discount += 6;
  }
  const flows = data.accounts
    .get(x.b)
    .in.filter((y) => y.t <= x.t && y.t >= x.t - 86400000 && y.m === x.m);
  if (new Set(flows.map((y) => y.a)).size >= 3) {
    points.push(
      "Равные взносы от нескольких отправителей похожи на общий сбор.",
    );
    discount += 8;
  }
  if (sign.has("batch"))
    points.push("Возможна плановая массовая выплата. Это уже учтено в балле.");
  if (sign.has("geo"))
    points.push("Город терминала может отличаться от местонахождения клиента.");
  if (sign.has("route") || sign.has("pool") || sign.has("via")) {
    cautions.push(
      "Проверьте договоры и назначение платежей. Связь сумм не подтверждает общий источник.",
    );
    discount = 0;
  }
  if (b.n < 4)
    cautions.push("Мало истории отправителя для устойчивого сравнения.");
  if (!points.length)
    points.push(
      "Убедительных встречных признаков в файле нет. Запросите контекст платежа.",
    );
  return {
    points,
    cautions,
    trial: Math.max(0, x.score - Math.min(discount, 16)),
  };
}
// Directed unweighted graph. Brandes shortest paths and PageRank with dangling nodes.
function network(data, high = true) {
  const ids = data.list.map((a) => a.id),
    n = ids.length,
    index = new Map(ids.map((id, i) => [id, i]));
  const adj = ids.map(() => new Set()),
    neighbors = ids.map(() => new Set());
  for (const x of data.rows) {
    if ((high && x.score < 70) || x.a === x.b) continue;
    let a = index.get(x.a),
      b = index.get(x.b);
    adj[a].add(b);
    neighbors[a].add(b);
    neighbors[b].add(a);
  }
  let pr = ids.map(() => 1 / n),
    between = ids.map(() => 0);
  for (let step = 0; step < 55; step++) {
    const sink = pr.reduce((s, v, i) => s + (adj[i].size ? 0 : v), 0);
    let next = ids.map(() => (0.15 + 0.85 * sink) / n);
    for (let i = 0; i < n; i++)
      for (const j of adj[i]) next[j] += (0.85 * pr[i]) / adj[i].size;
    pr = next;
  }
  for (let i = 0; i < n; i++) {
    if (!adj[i].size) continue;
    const queue = [i],
      prev = ids.map(() => []),
      dist = ids.map(() => -1),
      ways = ids.map(() => 0),
      delta = ids.map(() => 0);
    dist[i] = 0;
    ways[i] = 1;
    for (let k = 0; k < queue.length; k++) {
      const u = queue[k];
      for (const v of adj[u]) {
        if (dist[v] === -1) {
          dist[v] = dist[u] + 1;
          queue.push(v);
        }
        if (dist[v] === dist[u] + 1) {
          ways[v] += ways[u];
          prev[v].push(u);
        }
      }
    }
    for (const v of queue.reverse()) {
      for (const u of prev[v]) delta[u] += (ways[u] / ways[v]) * (1 + delta[v]);
      if (v !== i) between[v] += delta[v];
    }
  }
  return ids.map((id, i) => ({
    id,
    degree: neighbors[i].size,
    pr: pr[i],
    between: between[i],
    dc: neighbors[i].size / Math.max(1, n - 1),
  }));
}
function forest(rows) {
  let state = 1729;
  function rnd() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const cache = [0, 0, 1];
  function c(n) {
    if (n < 3) return cache[n];
    return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
  }
  const sent = new Map(),
    recv = new Map();
  const features = [...rows]
    .sort((a, b) => a.t - b.t || a.id.localeCompare(b.id))
    .map((o) => {
      const past = sent.get(o.a) || [],
        incoming = recv.get(o.b) || [];
      const f = [
        Math.log1p(o.m),
        Math.log1p(o.age),
        Math.cos((o.h * Math.PI) / 12),
        Math.sin((o.h * Math.PI) / 12),
        past.filter((y) => o.t - y.t <= 1200000).length,
        new Set(incoming.filter((y) => o.t - y.t <= 3600000).map((y) => y.a))
          .size,
        Math.log(o.m / (median(past.map((y) => y.m)) || o.m)),
        Number(past.some((y) => y.b === o.b)),
      ];
      past.push(o);
      incoming.push(o);
      sent.set(o.a, past);
      recv.set(o.b, incoming);
      return { o, f, len: 0 };
    });
  const size = Math.min(256, rows.length),
    max = Math.ceil(Math.log2(size));
  function tree(items, depth) {
    if (items.length < 2 || depth >= max)
      return { leaf: depth + c(items.length) };
    const dims = [];
    for (let j = 0; j < 8; j++) {
      const vs = items.map((y) => y.f[j]),
        lo = Math.min(...vs),
        hi = Math.max(...vs);
      if (lo < hi) dims.push([j, lo, hi]);
    }
    if (!dims.length) return { leaf: depth + c(items.length) };
    const [j, lo, hi] = dims[Math.floor(rnd() * dims.length)],
      cut = lo + (hi - lo) * rnd();
    return {
      j,
      cut,
      l: tree(
        items.filter((y) => y.f[j] <= cut),
        depth + 1,
      ),
      r: tree(
        items.filter((y) => y.f[j] > cut),
        depth + 1,
      ),
    };
  }
  if (size < 3) return new Map();
  for (let i = 0; i < 80; i++) {
    const sample = features.slice();
    for (let k = 0; k < size; k++) {
      const j = k + Math.floor(rnd() * (rows.length - k));
      [sample[k], sample[j]] = [sample[j], sample[k]];
    }
    const root = tree(sample.slice(0, size), 0);
    for (const x of features) {
      let v = root;
      while (v.leaf === undefined) v = x.f[v.j] <= v.cut ? v.l : v.r;
      x.len += v.leaf;
    }
  }
  return new Map(
    features.map((x) => [
      x.o.id,
      Math.round(1000 * 2 ** (-x.len / 80 / c(size))) / 10,
    ]),
  );
}
// Character n-gram classifier for Russian-language questions. All answers are grounded locally.
const training = {
  risk: "почему высокий риск|за что баллы|объясни оценку счёта|причины тревоги|что подозрительно|почему этот счет опасен",
  money:
    "куда ушли деньги|кому перевел средства|кто получал платежи|покажи путь денег|куда отправил|исходящие переводы",
  links:
    "связи с другими счетами|с кем связан|соседи и посредники|главный узел сети|сетевые связи|кто связан",
  other:
    "возможна ошибка|обычная покупка|невиновные объяснения|ложная тревога|альтернативные объяснения|аргументы против|ложное срабатывание",
  check:
    "что проверить дальше|план проверки|что делать|следующий шаг|рекомендация аналитику|как проверить",
  in: "кто отправил деньги|откуда поступили деньги|источник поступлений|входящие переводы|кто отправитель|от кого пришли средства",
  time: "когда появился риск|история событий|когда сработал сигнал|первая тревога|хронология переводов",
};
function grams(t) {
  return new Set(
    t
      .toLowerCase()
      .replaceAll("ё", "е")
      .split(/[^а-яa-z0-9]+/)
      .filter((w) => w.length > 2)
      .flatMap((w) => [
        w,
        ...Array.from({ length: w.length - 2 }, (_, i) => w.slice(i, i + 3)),
      ]),
  );
}
const examples = Object.entries(training).flatMap(([intent, text]) =>
  text.split("|").map((t) => [intent, grams(t)]),
);
function intent(t) {
  const input = grams(t);
  let best = 0.2,
    answer = "";
  for (const [key, g] of examples) {
    const s =
      [...g].filter((x) => input.has(x)).length /
      Math.sqrt(g.size * input.size);
    if (s > best) {
      best = s;
      answer = key;
    }
  }
  return answer;
}
if (typeof module !== "undefined")
  module.exports = { forest, network, behavior, alternative, intent };
