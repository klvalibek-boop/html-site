// Independent implementation of a rules -> typologies -> review queue pipeline.
// The score of an investigation is separate from the contest score.
const types = {
  split: [
    "Разделение и сбор",
    "Совпадают время, промежуточные суммы и конечный счёт. Проверьте, нет ли общего договора на эти платежи.",
  ],
  loop: [
    "Возврат по кругу",
    "Почти вся сумма вернулась к отправителю через другие счета. Проверьте возможный возврат долга.",
  ],
  transit: [
    "Цепочка посредников",
    "Сопоставьте суммы и время соседних переводов. Близкие суммы могут совпасть случайно.",
  ],
  pool: [
    "Сбор и вывод",
    "Молодой счёт собрал средства от разных отправителей и перевёл почти всё дальше. Проверьте назначение сбора.",
  ],
  limit: [
    "Повторные платежи",
    "Сравните серию платежей одной паре счетов с графиком регулярных взносов.",
  ],
  night: [
    "Ночная серия",
    "Проверьте, были ли ночные отправления разным получателям обычны для этого счёта.",
  ],
};
function investigations(data) {
  const list = [];
  function add(kind, raw, index = -1) {
    const rows = [...new Set(raw)].sort((a, b) => a.t - b.t);
    const first = rows[0],
      last = rows.at(-1),
      path = data.paths[index];
    const count = new Set(rows.flatMap((o) => [o.a, o.b])).size;
    let start = first.m,
      end = last.m;
    if (kind === "split") {
      if (first.a === path.hub)
        start = rows
          .filter((o) => o.a === path.hub)
          .reduce((s, o) => s + o.m, 0);
      end = rows.filter((o) => o.b === path.sink).reduce((s, o) => s + o.m, 0);
    }
    if (kind === "pool") start = rows.slice(0, -1).reduce((s, o) => s + o.m, 0);
    const comparable = !["night", "limit"].includes(kind);
    const ratio = comparable ? end / start : null;
    const factors =
      kind === "split"
        ? [
            [45, "Разные ветви сходятся"],
            [25, "Пересылка в пределах часа"],
            [20, "На каждой ветви сохранилось от 90%"],
            [
              first.a !== path.hub ? 10 : 0,
              "Есть входящий перевод перед разделением",
            ],
          ]
        : kind === "loop"
          ? [
              [50, "Возврат на исходный счёт"],
              [30, "Вернулось от 90%"],
              [15, "Маршрут замкнулся за шесть часов"],
            ]
          : kind === "pool"
            ? [
                [35, "Не менее шести отправителей"],
                [35, "Почти вся сумма ушла дальше"],
                [15, "Возраст счёта до 30 дней"],
              ]
            : kind === "transit"
              ? [
                  [40, "Похожие суммы"],
                  [15, "До часа между переводами"],
                  [rows.length >= 3 ? 25 : 0, "Не менее двух посредников"],
                ]
              : kind === "limit"
                ? [
                    [40, "Близость к порогу"],
                    [35, "Повторы у одной пары счетов"],
                  ]
                : [
                    [15, "Ночное время"],
                    [60, "От четырёх разных получателей за 20 минут"],
                  ];
    const exclude =
      kind === "pool"
        ? ["pool"]
        : kind === "night"
          ? ["burst"]
          : kind === "limit"
            ? ["limit"]
            : ["route", "via"];
    const baseline = rows.map((o) =>
      Math.min(
        100,
        [...o.signals]
          .filter(([k]) => !exclude.includes(k))
          .map(([, v]) => v.w)
          .sort((a, b) => b - a)
          .slice(0, 3)
          .reduce((s, n) => s + n, 0),
      ),
    );
    list.push({
      kind,
      rows,
      count,
      index,
      start,
      end,
      ratio,
      factors: factors.filter(([n]) => n),
      score: factors.reduce((s, [n]) => s + n, 0),
      baseline,
    });
  }
  data.paths.forEach((p, i) =>
    add(p.split ? "split" : p.loop ? "loop" : "transit", p.route, i),
  );
  for (const r of data.pools) add("pool", r);
  for (const kind of ["night", "limit"]) {
    const groups = new Map();
    for (const o of [...data.rows].sort((a, b) => a.t - b.t)) {
      if (kind === "night" && !(o.h < 6 && o.signals.has("burst"))) continue;
      if (kind === "limit" && o.signals.get("limit")?.w !== 83) continue;
      const key =
        kind === "night"
          ? o.a
          : o.a +
            ">" +
            o.b +
            "@" +
            [50000, 100000, 200000, 500000, 1000000].find(
              (b) => o.m < b && o.m >= 0.98 * b,
            );
      const group = groups.get(key) || [];
      group.push(o);
      groups.set(key, group);
      while (o.t - group[0].t > (kind === "night" ? 20 : 360) * 60000)
        group.shift();
      if (
        kind === "night"
          ? new Set(group.map((y) => y.b)).size >= 4
          : group.length >= 3
      ) {
        const prev = list.find(
          (c) => c.kind === kind && c.rows.some((y) => group.includes(y)),
        );
        if (prev) list.splice(list.indexOf(prev), 1);
        add(kind, [...(prev?.rows || []), ...group]);
      }
    }
  }
  return list.sort((a, b) => b.score - a.score || a.rows[0].t - b.rows[0].t);
}
if (typeof module !== "undefined") module.exports = { investigations };
