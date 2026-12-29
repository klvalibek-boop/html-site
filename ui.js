const $ = (id) => document.getElementById(id),
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
const labels = ["Низкий", "Средний", "Высокий"],
  badge = (n) =>
    '<span class="badge c' +
    level(n) +
    '">' +
    n +
    " · " +
    labels[level(n)] +
    "</span>";
const money = (m) => fmt(m) + " ₸";
let caseList = [],
  d,
  tab,
  selected,
  focusId,
  q,
  filter,
  page,
  marked,
  depth,
  pathIndex;
function save(name, s, type = "text/csv;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([s], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function load(raw, name, scoped = false) {
  try {
    const data = scoped ? raw : analyze(raw);
    document.getElementById("traceChat")?.disposeChat?.();
    d = data;
    resetDesk();
    trials.clear();
    marked = new Set();
    if (!scoped) rememberFile(data, name);
    else if (data === originalFile.data)
      ({ marked, session, chosen } = originalFile);
    updateScope();
    depth = 1;
    pathIndex = -1;
    $("err").textContent = "";
    $("source").textContent =
      name +
      (data === originalFile.data ? "" : " · выборка " + data.rows.length);
    $("stats").innerHTML = [
      "Операции",
      "Счета",
      "Общая сумма",
      "Высокий риск · ≥ 70",
    ]
      .map(
        (s, i) =>
          '<div class="stat"><span class="muted">' +
          s +
          "</span><strong>" +
          [
            fmt(d.rows.length),
            fmt(d.list.length),
            money(d.rows.reduce((v, x) => v + x.m, 0)),
            d.rank.filter((x) => x.score >= 70).length,
          ][i] +
          "</strong></div>",
      )
      .join("");
    go(0);
  } catch (e) {
    $("err").textContent =
      "Файл не загружен. " + e.message + ". На экране предыдущие данные.";
  }
}
$("file").onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  e.target.value = "";
  try {
    load(await f.text(), f.name);
  } catch {
    $("err").textContent = "Не удалось прочитать файл";
  }
};
function demo() {
  load(sample, "transactions.csv");
}
function go(i) {
  job++;
  tab = i;
  page = 0;
  q = "";
  filter = i === 0 && d.rank[0].score >= 70 ? "2" : "all";
  $("tabs").innerHTML = [
    "Риски",
    "Все операции",
    "Счета",
    "Граф связей",
    "Расследования",
    "Группы",
    "Сверка",
    "Досье",
    "Аналитика",
    "Методика",
    "Обучение ИИ",
  ]
    .map(
      (s, j) =>
        `<button class="${i === j ? "on" : ""}" onclick="go(${j})">${s}</button>`,
    )
    .join("");
  const nav = $("tabs"),
    active = nav.querySelector(".on");
  if (active && nav.scrollWidth > nav.clientWidth)
    nav.scrollLeft = active.offsetLeft - nav.offsetLeft - 10;
  guide(i);
  if (i === 10) return coachPanel();
  if (i === 9) return methodology("split");
  if (i === 7) return lab();
  if (i === 8) return explore();
  if (i === 5) return community();
  if (i === 6) return checks();
  if (i === 4) {
    caseList = investigations(d);
    showCases(0);
    return;
  }
  if (i === 3) {
    if (d.paths.length) route(0);
    else graph(d.list[0].id);
    return;
  }
  $("left").innerHTML =
    `<div class="tools"><h2>${["Очередь проверки", "Данные CSV", "Риск по счетам"][i]}</h2><input class="push" placeholder="Найти ID или счёт" oninput="q=this.value.trim().toLowerCase();page=0;table()"><select aria-label="Фильтр" onchange="filter=this.value;page=0;table()"><option value="all">Все уровни</option><option value="2">Высокий</option><option value="1">Средний</option><option value="0">Низкий</option><option value="flag">Отмеченные</option></select></div><div id="table"></div>`;
  document.querySelector("#left select").value = filter;
  table();
}
function key(x) {
  return (x.all ? "a" : "t") + x.id;
}
function table(keep = false) {
  let acc = tab === 2;
  let rows = (acc ? d.list : tab === 0 ? d.rank : d.rows).filter(
    (x) =>
      [x.id, x.a, x.b].join(" ").toLowerCase().includes(q) &&
      (filter === "all" ||
        (filter === "flag" ? marked.has(key(x)) : level(x.score) === +filter)),
  );
  page = Math.max(0, Math.min(page, Math.ceil(rows.length / 10) - 1));
  let part = rows.slice(page * 10, page * 10 + 10);
  if (!keep || !part.includes(selected)) selected = part[0];
  let heads = acc
    ? ["Счёт", "Риск", "Входящие", "Исходящие", "Связи"]
    : [
        "Операция",
        "Риск",
        "Откуда → Куда",
        "Сумма",
        "Дата и время",
        "Канал",
        "Город",
        "Возраст, дн.",
      ];
  $("table").innerHTML =
    '<div class="scroll"><table class="' +
    (acc ? "accountTable" : "transferTable") +
    '"><thead><tr>' +
    heads.map((h) => "<th>" + h + "</th>").join("") +
    "</tr></thead><tbody>" +
    part
      .map(
        (x, i) =>
          `<tr data-i="${i}" class="${x === selected ? "sel" : ""}"><td class="mono">${marked.has(key(x)) ? "⚑ " : ""}${x.id}</td><td>${badge(x.score)}</td>` +
          (acc
            ? `<td>${x.in.length}</td><td>${x.out.length}</td><td>${x.links.size}</td>`
            : `<td>${x.a} → ${x.b}</td><td class="num"><b>${money(x.m)}</b></td><td>${x.date}</td><td>${esc(x.ch)}</td><td>${esc(x.city)}</td><td>${x.age}</td>`) +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div>" +
    `<div class="tools muted">${rows.length ? page * 10 + 1 : 0}–${page * 10 + part.length} из ${rows.length}<button class="push" onclick="page--;table()" ${page ? "" : "disabled"}>Назад</button><button onclick="page++;table()" ${(page + 1) * 10 >= rows.length ? "disabled" : ""}>Далее</button></div>`;
  document.querySelectorAll("tbody tr").forEach(
    (tr) =>
      (tr.onclick = () => {
        selected = part[tr.dataset.i];
        table(true);
        if (innerWidth <= 960) $("right").scrollIntoView();
      }),
  );
  if (selected) detail(selected);
  else $("right").textContent = "Нет совпадений. Измените фильтр.";
}
function detail(x) {
  let a = x.all,
    p = a ? null : d.paths.find((p) => p.route.includes(x));
  $("right").innerHTML =
    `<button class="returnList" onclick="document.getElementById('left').scrollIntoView()">Назад к списку</button><div class="row"><h2>${x.id}</h2><div class="push">${badge(x.score)}</div></div>` +
    (a
      ? `<p class="muted">Оценка по самой рискованной операции</p><p>Получено · ${money(x.in.reduce((s, r) => s + r.m, 0))}<br>Отправлено · ${money(x.out.reduce((s, r) => s + r.m, 0))}</p>`
      : `<h2 style="margin-top:14px">${money(x.m)}</h2><small>${x.date} · ${esc(x.city)} · ${esc(x.ch)}</small><div class="map">${draw(p ? p.route : [x], null)}</div>`) +
    "<h3>Почему такая оценка</h3>" +
    x.why.map((w) => '<p class="reason">' + esc(w) + "</p>").join("") +
    `<button class="wide primary" id="mark">${marked.has(key(x)) ? "✓ Снять отметку" : "⚑ Отметить для проверки"}</button>` +
    (tab !== 3
      ? `<button class="wide" onclick="openGraph('${a ? x.id : x.a}',${p ? d.paths.indexOf(p) : -1})">Открыть граф связей</button>`
      : "") +
    (a
      ? `<button class="wide" onclick="report('${x.id}')">Отчёт по счёту · CSV</button><h3>Операции счёта</h3>` +
        x.all
          .map(
            (o) =>
              `<button class="route" onclick="findTx('${o.id}')">${o.id} · ${money(o.m)} · ${o.score}/100<br>${o.a} → ${o.b}</button>`,
          )
          .join("")
      : "");
  if (a) explain(x);
  if (!a) {
    const sum = [...x.signals.values()]
      .sort((a, b) => b.w - a.w)
      .slice(0, 3)
      .map((f) => f.w);
    $("right")
      .querySelector("h3")
      .insertAdjacentHTML(
        "afterend",
        "<small>" +
          (sum.join(" + ") || "0") +
          " = " +
          sum.reduce((a, b) => a + b, 0) +
          (sum.reduce((a, b) => a + b, 0) > 100 ? " · максимум 100" : "") +
          "</small>",
      );
    $("right")
      .querySelector(".map")
      .insertAdjacentHTML(
        "beforebegin",
        '<div class="row contacts">' +
          [x.a, x.b]
            .map(
              (id, j) =>
                `<button onclick="accountCard('${id}')">${j ? "Получатель" : "Отправитель"} · ${id}</button>`,
            )
            .join("") +
          "</div>",
      );
    if (p)
      $("right")
        .querySelector(".map")
        .insertAdjacentHTML(
          "afterend",
          `<button class="wide primary" onclick="openGraph('${x.a}',${d.paths.indexOf(p)})">Показать маршрут · ${p.route.length} операций</button>`,
        );
  }
  const target = a ? x.id : x.a;
  chosen = target;
  $("mark").insertAdjacentHTML(
    "afterend",
    `<div class="row" style="margin-top:9px"><button onclick="jump('${target}')">Досье · ${target}</button><button onclick="makePDF('${target}')">PDF счёта</button></div>`,
  );
  if (!a) {
    const cf = alternative(d, x);
    $("mark").insertAdjacentHTML(
      "beforebegin",
      `<details class="box"><summary>Проверка ложной тревоги</summary><p>${[...cf.points, ...cf.cautions].join(" ")}</p><small>Балл с пробной поправкой · ${cf.trial}. Выгрузка не меняется.</small></details>`,
    );
  }
  if (!a) {
    $("mark").insertAdjacentHTML("beforebegin", profile(x));
    $("mark").insertAdjacentHTML(
      "afterend",
      `<button class="wide" onclick="openCoach('${x.id}')">Обучение ИИ · похожие операции</button>`,
    );
    simulate(x);
  } else if (tab === 3 && d.paths[pathIndex]) {
    const r = d.paths[pathIndex].route,
      ins = r.filter((o) => o.b === x.id).length,
      outs = r.filter((o) => o.a === x.id).length;
    const role =
      outs > 1
        ? "Распределитель"
        : ins > 1
          ? "Сборщик"
          : ins && outs
            ? "Посредник или участник цикла"
            : ins
              ? "Конечный узел"
              : "Источник";
    $("right").firstElementChild.insertAdjacentHTML(
      "afterend",
      '<p class="tag">Роль в маршруте · ' + role + "</p>",
    );
  }
  $("mark").onclick = () => {
    let k = key(x);
    if (marked.has(k)) marked.delete(k);
    else marked.add(k);
    tab === 3 ? detail(x) : table(true);
  };
}
function findTx(id) {
  go(1);
  q = id.toLowerCase();
  document.querySelector(".tools input").value = id;
  const matches = d.rows.filter((x) =>
    [x.id, x.a, x.b].join(" ").toLowerCase().includes(q),
  );
  selected = matches.find((x) => x.id === id);
  page = Math.max(0, Math.floor(matches.indexOf(selected) / 10));
  table(true);
  revealDetail();
}
function report(id) {
  const a = d.accounts.get(id);
  save(
    id + ".csv",
    "\uFEFFaccount,account_score,transaction_id,timestamp,sender,receiver,amount,risk_score,reasons\n" +
      a.all
        .map((x) =>
          [
            id,
            a.score,
            x.id,
            x.date,
            x.a,
            x.b,
            x.m,
            x.score,
            '"' + x.why.join(" | ") + '"',
          ].join(","),
        )
        .join("\n"),
  );
}
function openGraph(id, i) {
  go(3);
  if (i >= 0) route(i);
  else graph(id);
  $("tabs").scrollIntoView();
}
function route(i) {
  pathIndex = i;
  focusId = d.paths[i].route[0].b;
  renderGraph();
}
function graph(id) {
  pathIndex = -1;
  focusId = id;
  renderGraph();
}
function draw(edges, center) {
  let ids = [
    ...new Set([
      ...(center ? [center] : []),
      ...edges.flatMap((x) => [x.a, x.b]),
    ]),
  ];
  const split = !center && d.paths.find((p) => p.split && p.route === edges);
  let n = ids.length,
    loop = !center && edges.length >= 3 && edges.at(-1).b === edges[0].a;
  let W = center ? Math.max(680, n * 48) : Math.max(320, n * 126),
    H = center
      ? Math.max(370, n * 46 + 80)
      : split
        ? 110 * split.arms.length
        : loop
          ? 260
          : 120;
  let points = new Map();
  ids.forEach((id, i) => {
    let x, y;
    if (center) {
      let angle = (2 * Math.PI * (i - 1)) / Math.max(1, n - 1);
      x = W / 2 + (i ? (W / 2 - 75) * Math.cos(angle) : 0);
      y = H / 2 + (i ? (H / 2 - 52) * Math.sin(angle) : 0);
    } else if (split) {
      const funded = edges[0].a !== split.hub;
      const start = funded ? W * 0.28 : 60;
      x =
        id === split.hub
          ? start
          : id === split.sink
            ? W - 60
            : split.arms.includes(id)
              ? (start + W - 60) / 2
              : 55;
      y = split.arms.includes(id) ? 45 + 110 * split.arms.indexOf(id) : H / 2;
    } else if (loop) {
      x = W / 2 + (W / 2 - 60) * Math.cos(Math.PI + (2 * Math.PI * i) / n);
      y = 120 + 90 * Math.sin(Math.PI + (2 * Math.PI * i) / n);
    } else {
      x = ((i + 0.5) * W) / n;
      y = 51;
    }
    points.set(id, [x, y]);
  });
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" style="min-width:${center ? Math.min(W - 80, 2700) : 0}px" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#132338" opacity=".85"/><defs><marker id="arr" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0 L6 3 0 6Z" fill="#9cb8de"/></marker></defs>`;
  let pairs = new Map();
  for (let o of edges) {
    let k = o.a + ">" + o.b;
    if (!pairs.has(k)) pairs.set(k, []);
    pairs.get(k).push(o);
  }
  for (let group of pairs.values()) {
    let o = group[0],
      [x, y] = points.get(o.a),
      [u, v] = points.get(o.b),
      angle = Math.atan2(v - y, u - x),
      c = Math.cos(angle),
      s = Math.sin(angle);
    let b = pairs.has(o.b + ">" + o.a) ? 18 : 0;
    let path =
      o.a === o.b
        ? `M${x - 14} ${y - 9}c-42 -46 70 -46 29 0`
        : `M${x + 18 * c} ${y + 18 * s} Q${(x + u) / 2 - b * s} ${(y + v) / 2 + b * c} ${u - 21 * c} ${v - 21 * s}`;
    svg += `<path data-step="${edges.indexOf(o)}" d="${path}" fill="none" stroke="#9cb8de" stroke-width="2" marker-end="url(#arr)"><title>${group.map((r) => r.id + " · " + money(r.m)).join(" / ")}</title></path>`;
    if (!center)
      svg += `<text data-step="${edges.indexOf(o)}" x="${(x + u) / 2}" y="${(y + v) / 2 - 10}" text-anchor="middle" fill="white" font-size="11" stroke="#132338" stroke-width="4" paint-order="stroke">${money(o.m)}</text>`;
  }
  for (let [id, [x, y]] of points) {
    let score = d.accounts.get(id).score;
    svg += `<g data-id="${id}" transform="translate(${x} ${y})"><circle r="17" fill="${["#62dbc0", "#ffca72", "#ff827a"][level(score)]}" stroke="${id === center ? "white" : "#253954"}" stroke-width="3"/><text text-anchor="middle" y="4" fill="#111f33" font-size="12" font-weight="bold">${score}</text><text text-anchor="middle" y="35" font-size="12" fill="white" stroke="#132338" stroke-width="4" paint-order="stroke">${id}</text></g>`;
  }
  return svg + "</svg>";
}
function renderGraph() {
  let a = d.accounts.get(focusId),
    p = d.paths[pathIndex],
    edges;
  if (p) edges = p.route;
  else {
    let accounts = [a];
    if (depth === 2)
      accounts.push(...[...a.links].map((id) => d.accounts.get(id)));
    edges = [...new Set(accounts.flatMap((v) => v.all))];
  }
  $("left").innerHTML =
    `<div class="pad"><div class="row"><h2>${p ? (p.split ? "Разделение и сбор" : p.loop ? "Возврат по кругу" : "Цепочка переводов") : focusId}</h2><button class="push" onclick="depth=1;graph(focusId)">1 шаг</button><button onclick="depth=2;graph(focusId)">2 шага</button><button onclick="save(focusId+'.svg',document.querySelector('.map').innerHTML,'image/svg+xml')">SVG</button></div><div class="map">${draw(edges, p ? null : focusId)}</div><small>Нажмите на узел, чтобы открыть счёт. Число внутри — риск счёта.</small><p>${badge(15).replace("15 · ", "0–39 · ")} ${badge(40).replace("40 · ", "40–69 · ")} ${badge(70).replace("70 · ", "70–100 · ")}</p>` +
    (p
      ? p.route
          .map(
            (x) =>
              `<button class="route" onclick="findTx('${x.id}')"><b>${x.id}</b> · ${x.date} · ${x.a} → ${x.b} · ${money(x.m)}</button>`,
          )
          .join("")
      : `<p>Радиус в шагах — ${depth}. Переводов — ${edges.length}. Повторные переводы объединены на стрелке.</p>`) +
    "<h3>Найденные цепочки · " +
    d.paths.length +
    "</h3>" +
    d.paths
      .map(
        (v, i) =>
          `<button class="route ${pathIndex === i ? "active" : ""}" onclick="route(${i})"><b>${v.split ? "Разделение и сбор" : v.loop ? "↻ Возврат" : "→ Транзит"}</b> · ${v.split ? v.hub + " → (" + v.arms.join(", ") + ") → " + v.sink : [v.route[0].a, ...v.route.map((o) => o.b)].join(" → ")}</button>`,
      )
      .join("") +
    "</div>";
  document.querySelectorAll("g[data-id]").forEach(
    (g) =>
      (g.onclick = () => {
        focusId = g.dataset.id;
        detail(d.accounts.get(focusId));
        if (innerWidth <= 960) $("right").scrollIntoView();
      }),
  );
  const view = document.querySelector("#left .map");
  view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2;
  view.scrollTop = (view.scrollHeight - view.clientHeight) / 2;
  if (p) {
    replay(p);
    view.insertAdjacentHTML("afterend", flowSummary(p));
  }
  detail(a);
}
document.addEventListener("click", (e) => {
  const node = e.target.closest("#right g[data-id]");
  if (node) openGraph(node.dataset.id, -1);
});
function profile(x) {
  const a = d.accounts.get(x.a);
  const old = a.out
    .filter((o) => o.t < x.t)
    .map((o) => o.m)
    .sort((u, v) => u - v);
  const k = old.length >> 1;
  return (
    '<h3>История отправителя</h3><p class="reason">' +
    (!old.length
      ? "Нет прошлых отправлений. Доступно " + old.length
      : "Медиана по " +
        old.length +
        " прошлым переводам · " +
        money((old[k] + old[old.length - 1 - k]) / 2)) +
    "</p>"
  );
}
function simulate(x) {
  if (!x.signals.size) return;
  const panel = document.createElement("details");
  panel.style.marginTop = "12px";
  panel.innerHTML =
    '<summary style="color:var(--accent);cursor:pointer;font-weight:bold">Что, если убрать признак?</summary><p class="muted">Пробный расчёт для этой строки. Экспорт не меняется.</p>' +
    [...x.signals.values()]
      .map(
        (f) =>
          '<label style="display:block;background:#eff3fa;color:#172843;font-size:13px;margin:5px 0"><input type="checkbox" style="width:auto;min-width:0" checked value="' +
          f.w +
          '"> +' +
          f.w +
          " · " +
          esc(f.why) +
          "</label>",
      )
      .join("") +
    '<p id="trial"></p>';
  $("mark").before(panel);
  panel.onchange = () => {
    let n = Math.min(
      100,
      [...panel.querySelectorAll("input:checked")]
        .map((c) => +c.value)
        .sort((a, b) => b - a)
        .slice(0, 3)
        .reduce((a, b) => a + b, 0),
    );
    $("trial").innerHTML = "Было " + x.score + " → " + badge(n);
  };
  panel.onchange();
}
function replay(p) {
  const box = document.createElement("div"),
    map = document.querySelector("#left .map"),
    r = p.route;
  map.before(box);
  box.innerHTML =
    '<div class="row" style="margin:12px 0"><button id="play" class="primary">▶ Воспроизвести</button><input id="pos" type="range" min="1" max="' +
    r.length +
    '" value="' +
    r.length +
    '" aria-label="Шаг"><select id="speed"><option>1×</option><option>2×</option><option>5×</option><option>10×</option></select></div><b id="when"></b><br><small>Шаги по порядку переводов. Баллы внутри графа пересчитываются по времени. Карточка справа показывает итог файла.</small>';
  let timer;
  function stop() {
    clearTimeout(timer);
    timer = null;
    if (box.isConnected) $("play").textContent = "▶ Воспроизвести";
  }
  function show() {
    const n = +$("pos").value,
      o = r[n - 1];
    $("when").textContent =
      n +
      " / " +
      r.length +
      " · " +
      o.date +
      " · " +
      o.a +
      " → " +
      o.b +
      " · " +
      money(o.m);
    const state = snapshot(o.t);
    $("when").textContent +=
      " · риск перевода на тот момент " + state.ops.get(o.id) + "/100";
    map.querySelectorAll("g[data-id]").forEach((g) => {
      const v = state.accounts.get(g.dataset.id);
      g.querySelector("text").textContent = v ?? "–";
      g.querySelector("circle").setAttribute(
        "fill",
        v === undefined
          ? "#94a6b6"
          : ["#62dbc0", "#ffca72", "#ff827a"][level(v)],
      );
    });
    map.querySelectorAll("[data-step]").forEach((el) => {
      const k = +el.dataset.step;
      el.style.opacity = k < n ? 1 : 0.09;
      if (el.tagName === "path")
        el.setAttribute("stroke", k === n - 1 ? "#6cf6c4" : "#9cb8de");
    });
  }
  function tick() {
    if (!box.isConnected) return;
    show();
    if (+$("pos").value >= r.length) return stop();
    $("play").textContent = "Ⅱ Пауза";
    timer = setTimeout(
      () => {
        if (box.isConnected) {
          $("pos").stepUp();
          tick();
        }
      },
      2300 / parseInt($("speed").value),
    );
  }
  $("play").onclick = () => {
    if (timer) return stop();
    if (+$("pos").value === r.length) $("pos").value = 1;
    tick();
  };
  $("pos").oninput = () => {
    stop();
    show();
  };
  show();
}
function showCases(i) {
  const cases = caseList,
    c = cases[i];
  $("left").innerHTML =
    '<div class="pad"><h2>Связанные события · ' +
    cases.length +
    '</h2><p class="muted">Приоритет сценария складывается из признаков схемы. Отдельные операции проверяйте и во вкладке «Риски».</p><div id="casebuttons"></div></div>';
  if (!c) {
    $("right").textContent = "Связанных событий по шести сценариям нет.";
    return;
  }
  $("casebuttons").innerHTML = cases
    .map(
      (v, j) =>
        `<button class="route ${i === j ? "active" : ""}" onclick="showCases(${j})"><span style="float:right">${badge(v.score)}</span><b>${types[v.kind][0]}</b><br>${v.rows[0].date.slice(5, 16)} · операций ${v.rows.length} · счетов ${v.count}<br><small>${v.rows[0].id} — ${v.rows.at(-1).id}</small></button>`,
    )
    .join("");
  const high = c.rows.filter((o) => o.score >= 70).length,
    alt = c.baseline.filter((s) => s >= 70).length;
  $("right").innerHTML =
    `<h2>${types[c.kind][0]}</h2><small>Приоритет сценария · ${c.score}/100</small>
 ${c.index >= 0 ? '<div class="map">' + draw(d.paths[c.index].route, null) + '</div><button class="primary wide" onclick="openGraph(\'' + c.rows[0].a + "'," + c.index + ')">▶ Показать движение денег</button>' : ""}
 <p>${c.ratio !== null ? money(c.start) + " → " + money(c.end) + " · " + fmt(c.ratio * 100) + "%" : "Всего " + money(c.rows.reduce((s, o) => s + o.m, 0))}</p>
 ${c.factors.map(([n, s]) => '<p class="reason"><b>+' + n + "</b> " + s + "</p>").join("")}
 <h3>Что проверить</h3><p>${types[c.kind][1]}</p>
 <div style="background:#e9f0ff;padding:12px;border-radius:8px"><b>Сколько операций набрали ≥ 70</b><br>С признаком схемы — ${high} из ${c.rows.length}<br>Без него — ${alt} из ${c.rows.length}</div>
 <small>Пробный расчёт исключает вклад выбранной категории. Экспорт не меняется.</small>
 <h3>Операции · балл / без признака</h3>${c.rows.map((o, k) => `<button class="route" onclick="findTx('${o.id}')"><b>${o.id}</b> · ${o.score} / ${c.baseline[k]}<br>${o.a} → ${o.b} · ${money(o.m)}</button>`).join("")}`;
  if (innerWidth <= 960) $("right").scrollIntoView();
}

// Review one operation at a time. Trial runs never replace the exported scores.
const trials = new Map();
function revealDetail() {
  $(innerWidth <= 960 ? "right" : "tabs").scrollIntoView();
}
function accountCard(id) {
  go(2);
  q = id.toLowerCase();
  document.querySelector(".tools input").value = id;
  const rows = d.list.filter((a) => a.id.toLowerCase().includes(q));
  selected = d.accounts.get(id);
  page = Math.floor(rows.indexOf(selected) / 10);
  table(true);
  revealDetail();
}
function guide(i) {
  const p = d.paths[0];
  $("guide").innerHTML =
    "<span>Решение принимает аналитик. Балл показывает приоритет проверки.</span>" +
    (i === 0 && p
      ? `<button onclick="findTx('${p.route[0].id}')">Разобрать ${p.route[0].id}</button>`
      : "") +
    (i === 0 ? '<button onclick="go(9)">Почему 70 баллов?</button>' : "");
}
function flowSummary(p) {
  const r = p.route,
    first = r[0],
    last = r.at(-1);
  const sum = (rows) => rows.reduce((s, x) => s + x.m, 0);
  const start =
    p.split && first.a === p.hub
      ? sum(r.filter((o) => o.a === p.hub))
      : first.m;
  const end = p.split ? sum(r.filter((o) => o.b === p.sink)) : last.m;
  const sec = (last.t - first.t) / 1000;
  return `<div class="flow"><div><small>В начале</small><b>${money(start)}</b></div>
  <div><small>${p.loop ? "Вернулось" : "В конце"} · ${fmt(Math.round((1000 * end) / start) / 10)}%</small><b>${money(end)}</b></div>
  <div><small>Время пути</small><b>${Math.floor(sec / 60)} мин ${sec % 60} с</b></div></div>
  <p class="muted">${
    p.split
      ? "Распределитель " +
        p.hub +
        " → " +
        p.arms.join(", ") +
        " → сборщик " +
        p.sink
      : p.loop
        ? "Похожая сумма вернулась на счёт " +
          first.a +
          ". Проверьте возможность обычного возврата"
        : "Возможные посредники · " +
          r
            .slice(0, -1)
            .map((x) => x.b)
            .join(" → ")
  }. Связь предполагается по времени и суммам.</p>`;
}
const patterns = {
  split: [
    "Разделение и сбор",
    "Две или больше ветвей выходят за 15 минут и сходятся за час. Каждый посредник отправляет 90–101% полученного. Совпадение адресата и времени усиливает сигнал. +89, с близким по сумме входящим переводом +93. Возможная альтернатива — расчёты с подрядчиками.",
  ],
  cycle: [
    "Возврат по кругу",
    "За 3–5 переводов к отправителю возвращается от 90% исходной суммы. До 4 часов на переход, весь путь до 6 часов. За замкнутый маршрут +94. Нужно исключить возврат долга.",
  ],
  pool: [
    "Сбор и вывод",
    "Счёт возрастом до 30 дней получает средства минимум от шести отправителей за 36 часов, затем переводит 85–101% общей суммы. +89 за сочетание признаков. Так же может выглядеть групповой сбор.",
  ],
  geo: [
    "Смена города",
    "Две последовательные операции через карту или банкомат в разных городах за 45 минут. +38 первой и +78 второй. Проверьте место обработки платежа. Город в записи может отличаться от местоположения клиента.",
  ],
};
function methodology(key) {
  if (!trials.has(key))
    trials.set(
      key,
      analyze(d.rows, key).rows.map((o) => o.score),
    );
  const trial = trials.get(key);
  const diff = d.rows
    .map((x, i) => ({ x, after: trial[i] }))
    .filter((o) => o.after !== o.x.score)
    .sort(
      (a, b) =>
        Number(b.after < 70 && b.x.score >= 70) -
          Number(a.after < 70 && a.x.score >= 70) || a.x.t - b.x.t,
    );
  const lost = diff.filter((o) => o.x.score >= 70 && o.after < 70);
  const high = d.rank.filter((x) => x.score >= 70);
  $("left").innerHTML = `<div class="pad"><h2>Что меняет каждое правило</h2>
  <p class="muted">Выберите признак. Пересчитаем весь файл без него, сохранив остальные правила. Экспорт останется прежним.</p>
  <div class="row">${Object.entries(patterns)
    .map(
      ([id, [title]]) =>
        `<button class="${id === key ? "primary" : ""}" onclick="methodology('${id}')">${title}</button>`,
    )
    .join("")}</div>
  <p>${patterns[key][1]}</p>
  <div class="flow"><div><small>Высокий риск</small><b>${high.length}</b></div><div><small>Без правила</small><b>${trial.filter((n) => n >= 70).length}</b></div><div><small>Ушли ниже 70</small><b>${lost.length}</b></div></div>
  <h3>Изменили оценку · ${diff.length}</h3>
  ${diff.length ? '<small>Нажмите на перевод, чтобы открыть причины и маршрут.</small><div class="changes">' + diff.map(({ x, after }) => `<button class="route" onclick="findTx('${x.id}')"><b>${x.id}</b> · ${money(x.m)} · ${x.a} → ${x.b}<br>${badge(x.score)} → ${badge(after)}</button>`).join("") + "</div>" : "В этом файле правило не изменило итоговых баллов."}
  <p class="muted">Разница показывает вклад признака. Для оценки точности нужны метки. При наличии разметки используйте <button onclick="go(6)">Сверку</button>.</p></div>`;
  $("right").innerHTML = `<h2>Откуда берутся баллы</h2>
  <p>0–39 · низкий, 40–69 · средний, от 70 · высокий. Порог 70 задан организаторами. Складываем три самых сильных сигнала, максимум 100. Счёт получает максимум по своим операциям.</p>
  <h3>Как выбраны веса</h3>
  <p>Веса экспертные. Слабым признакам даём до 30, отклонениям от привычного поведения 35–55. Редкие сочетания и связанные маршруты могут сразу набрать 70. Баллы не выражают вероятность.</p>
  <details open><summary>Суммы и история</summary><p>Ночь до 06:00 даёт 12, возраст до 7 дней даёт 10. Медиана устойчива к единичным крупным покупкам. После четырёх отправлений рост в 4 раза даёт 35, в 10 раз — 55. Для сумм от 100 000 ₸ рост в 10 раз учитываем даже с одной предыдущей операцией. Новый адресат при таком скачке добавляет 15 или 19 при истории от трёх операций. Короткая история менее надёжна.</p></details>
  <details><summary>Серии и транзит</summary><p>3 или 5 отправлений за 5 минут дают 42 или 72. Ночью 4 разных адресата за 20 минут дают 71. Дневные массовые веб-выплаты выделяем отдельно (+40 вместо серии). 4 или 6 отправителей за час дают 46 или 72.</p><p>Пересылка 85–101% за час даёт 48, от 95% за 15 минут — 72. Два посредника подряд дают 82 вместо транзита. Временные окна допускают задержки, но более медленные схемы можно пропустить.</p></details>
  <details><summary>Суммы под порогом</summary><p>До 0,5% ниже 50, 100, 200, 500 тысяч или миллиона тенге даёт 30. Три перевода одному адресату в пределах 2% ниже одной границы за шесть часов дают 83 вместо 30. Это условные ориентиры.</p></details>
  <h3>Контроль выгрузки</h3><p>${d.rows.length} уникальных ID · ${high.filter((x) => x.why.length >= 1 && x.why.length <= 3).length} из ${high.length} высоких оценок с объяснениями.</p>
  <small>Isolation Forest даёт независимую оценку необычности в разделе «Аналитика». В results.csv идут баллы правил.</small>`;
}
demo();
