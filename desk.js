let session,
  chosen,
  activeTime,
  chatLog = [],
  job = 0;
function resetDesk() {
  job++;
  session = {
    sorted: [...d.rows].sort((a, b) => a.t - b.t),
    graph: {},
    steps: new Map(),
    history: new Map(),
    complete: new Set(),
  };
  chosen = d.paths[0]?.hub || d.list[0].id;
  chatLog = [];
}
const model = () => (session.ml ??= forest(d.rows));
const central = (high = true) => (session.graph[high] ??= network(d, high));
function snapshot(t) {
  const cache = session.steps;
  if (!cache.has(t)) {
    const past = analyze(session.sorted.filter((o) => o.t <= t));
    cache.set(t, {
      accounts: new Map(past.list.map((a) => [a.id, a.score])),
      ops: new Map(past.rows.map((o) => [o.id, o.score])),
    });
    if (cache.size > 18) cache.delete(cache.keys().next().value);
  }
  return cache.get(t);
}
function jump(id) {
  chosen = id;
  go(7);
  document.getElementById("tabs").scrollIntoView({ block: "start" });
}
function routeName(p) {
  return p.split
    ? "Разделение и сбор"
    : p.loop
      ? "Возврат по кругу"
      : "Транзит";
}
const stat = (label, value) =>
  `<div class="metric"><small>${label}</small><b>${value}</b></div>`;
function sidebar(a) {
  const x = a.all[0],
    id = a.id,
    cf = alternative(d, x),
    ml = model().get(x.id);
  $("right").innerHTML =
    `<div class="row"><h2>${id}</h2><span class="push">${badge(a.score)}</span></div><p class="muted">Максимальная оценка · ${x.id}</p>
 <div class="row"><button class="primary" onclick="makePDF('${id}',this)">Скачать PDF</button><button onclick="openGraph('${id}',-1)">Граф счёта</button></div>
 <h3>Почему стоит проверить</h3>${x.why.map((w) => '<p class="reason">' + esc(w) + "</p>").join("")}
 <h3>Что говорит против тревоги</h3>${cf.points.map((s) => '<p class="soft">' + s + "</p>").join("")}
 <small>${cf.cautions.join(" ")}</small>
 <details class="box"><summary>Проверить поправку на поведение</summary><p>Текущий балл ${x.score} · пробный ${cf.trial}</p><small>От двух прошлых переводов тому же адресату −8, близость к медиане −6, равные взносы −8. Максимум −16. Для маршрута и транзита поправка отключена. Сценарий не меняет выгрузку.</small></details>
 <h3>Двойная проверка</h3><div class="metrics">${stat("Правила", x.score)}${stat("Isolation Forest", ml === undefined ? "Мало данных" : fmt(ml))}</div><small>Индекс необычности не равен вероятности мошенничества.</small>
 <button class="wide" onclick="findTx('${x.id}')">Проверить ${x.id}</button>`;
}
function lab() {
  const a = d.accounts.get(chosen) || d.list[0];
  chosen = a.id;
  $("left").innerHTML = `<div class="pad">
 <div class="row"><h2>Досье счёта</h2><select class="push" aria-label="Выбрать счёт" onchange="chosen=this.value;lab()">${d.list.map((v) => `<option ${v.id === a.id ? "selected" : ""} value="${v.id}">${v.id} · ${v.score}/100</option>`).join("")}</select></div>
 <div class="metrics">${stat("Получено", money(total(a.in)))}${stat("Отправлено", money(total(a.out)))}${stat("Контрагенты", a.links.size)}</div>
 <div class="row modes">${["Хронология", "Профиль", "Ассистент"].map((s, i) => `<button id="mode${i}" onclick="mode(${i})">${s}</button>`).join("")}</div>
 <div id="work"></div></div>`;
  sidebar(a);
  mode(0);
}
function mode(n) {
  job++;
  for (let i = 0; i < 3; i++) $("mode" + i).className = i === n ? "active" : "";
  const a = d.accounts.get(chosen);
  if (n === 0) timeline(a);
  if (n === 1) profileView(a);
  if (n === 2) assistant(a);
}
function timeline(a) {
  const rows = a.all.slice().sort((x, y) => x.t - y.t);
  $("work").innerHTML =
    `<h3>Когда счёт набрал 70 баллов?</h3><p id="onset" class="soft">Идёт пересчёт по времени…</p>
 <small>Каждая точка учитывает переводы до этого момента включительно. События с одинаковой секундой рассматриваются вместе. Связанный перевод может повлиять на счёт позже.</small><div id="spark"></div><div id="ticks"></div>`;
  const token = job;
  const events = new Set(rows.map((o) => o.t));
  // Include later events that change the risk of previously observed payments.
  async function run() {
    let ticks = session.history.get(a.id) || [];
    if (!session.complete.has(a.id)) {
      const times = [...new Set(session.sorted.map((o) => o.t))].filter(
        (t) => t >= rows[0].t,
      );
      const owned = new Map();
      for (const x of rows) {
        if (!owned.has(x.t)) owned.set(x.t, []);
        owned.get(x.t).push(x);
      }
      const marks = new Set();
      for (const r of [...d.paths.map((p) => p.route), ...d.pools])
        if (r.some((o) => o.a === a.id || o.b === a.id))
          for (const o of r) marks.add(o.t);
      for (const o of rows) {
        for (const v of d.accounts.get(o.a).out)
          if (v.t >= o.t && v.t - o.t <= 21600000) marks.add(v.t);
        for (const v of d.accounts.get(o.b).in)
          if (v.t >= o.t && v.t - o.t <= 3600000) marks.add(v.t);
      }
      for (const o of rows) {
        for (const v of d.accounts.get(o.b).out)
          if (v.t > o.t && v.t - o.t <= 129600000) marks.add(v.t);
      }
      const ordered = times.filter((t) => events.has(t) || marks.has(t));
      let prev = 0;
      for (const [i, t] of ordered.entries()) {
        if (token !== job || !$("ticks")?.isConnected) return;
        const state = snapshot(t),
          score = state.accounts.get(a.id) || 0;
        if (events.has(t) || score !== prev) {
          const ops = owned.get(t) || session.sorted.filter((o) => o.t === t);
          ticks.push({ t, score, ops, indirect: !events.has(t) });
        }
        prev = score;
        if (i % 3 === 2) await new Promise((resolve) => setTimeout(resolve, 0));
      }
      session.history.set(a.id, ticks);
      session.complete.add(a.id);
    }
    if (token !== job || !$("ticks")) return;
    const first = ticks.find((o) => o.score >= 70);
    $("onset").textContent = first
      ? "Первый сигнал в хронологии · " +
        first.ops[0].date +
        " · " +
        first.ops.map((x) => x.id).join(", ") +
        " · " +
        first.score +
        "/100"
      : "В хронологии порог 70 не достигнут.";
    const scale = (i) =>
      ticks.length === 1 ? 320 : 20 + (i * 600) / (ticks.length - 1);
    const points = ticks.map((v, i) => scale(i) + "," + (125 - v.score));
    $("spark").innerHTML =
      `<svg viewBox="0 0 640 150" width="100%" role="img" aria-label="Риск счёта по шагам"><path d="M20 55H620" stroke="#f59088" stroke-dasharray="6 5"/><text x="1" y="48" fill="#fa8383" font-size="14">70</text><polyline points="${points.join(" ")}" stroke="#41c9ac" fill="none" stroke-width="3"/>${ticks.map((v, i) => `<circle cx="${scale(i)}" cy="${125 - v.score}" r="5" fill="${v.score >= 70 ? "#ff8383" : "#41c9ac"}"><title>${v.ops[0].date} · ${v.score}</title></circle>`).join("")}</svg>`;
    $("ticks").innerHTML = ticks
      .map(
        (v) =>
          `<div class="row tick"><div><small>${v.ops[0].date}</small><br>${v.indirect ? "Изменение по цепочке" : v.ops.map((o) => o.a + " → " + o.b + " · " + money(o.m)).join("<br>")}<br>${v.ops.map((o) => `<button class="link" onclick="findTx('${o.id}')">${o.id}</button>`).join(" ")}</div><div class="push">${badge(v.score)}</div></div>`,
      )
      .join("");
  }
  run();
}
function profileView(a) {
  if (!a.out.length) {
    $("work").innerHTML =
      "<p>В файле нет исходящих платежей этого счёта. Сравнение недоступно.</p>";
    return;
  }
  $("work").innerHTML =
    '<h3>Сравнить с предыдущими отправлениями</h3><select id="past" aria-label="Перевод">' +
    a.out
      .map((x, i) => `<option value="${i}">${x.id} · ${x.date}</option>`)
      .join("") +
    '</select><div id="comparison"></div>';
  $("past").onchange = () => {
    const x = a.out[+$("past").value],
      b = behavior(a, x),
      n = b.n;
    const old = a.out.filter((y) => y.t < x.t),
      known = new Set(),
      newByDay = new Map();
    for (const o of [...old, x]) {
      const day = o.date.slice(0, 10);
      newByDay.set(day, (newByDay.get(day) || 0) + (known.has(o.b) ? 0 : 1));
      known.add(o.b);
    }
    const lastDay = x.date.slice(0, 10),
      current = newByDay.get(lastDay);
    newByDay.delete(lastDay);
    const lines = [
      [
        "Новых получателей за день",
        median([...newByDay.values()]) ?? "—",
        current,
      ],
      ["Сумма", b.before ? money(b.before) : "—", money(x.m)],
      ["За активный день", b.freq ? fmt(b.freq) : "—", b.today],
      ["В этот час", b.hours[x.h] + " из " + n, x.date.slice(11, 16)],
      ["Через этот канал", b.channels + " из " + n, esc(x.ch)],
      ["Этому адресату", b.same + " из " + n, x.b],
    ];
    $("comparison").innerHTML =
      `<p class="soft">${n < 4 ? "Короткая история. Выводы предварительные." : "Сумма относительно медианы · ×" + fmt(b.ratio)} Прошлых отправлений — ${n}.</p><div class="scroll"><table><tr><th>Показатель</th><th>До события</th><th>Сейчас</th></tr>${lines.map((l) => "<tr>" + l.map((v) => "<td>" + v + "</td>").join("") + "</tr>").join("")}</table></div><p class="muted">Сравниваем с медианами суммы и числа отправлений в предыдущие активные дни. Текущий день показан до выбранной операции.</p><h3>Распределение по часам</h3><div class="bars">${b.hours.map((v, i) => `<span title="${i} ч · ${v} переводов" style="height:${3 + (94 * v) / Math.max(1, ...b.hours)}%;background:${i === x.h ? "#ffaf66" : "#27baa6"}"></span>`).join("")}</div><div class="row"><small>00:00</small><small class="push">23:00</small></div>`;
  };
  $("past").value = a.out.indexOf(a.all.find((o) => o.a === a.id));
  $("past").onchange();
}
function assistant(a) {
  const questions = [
    "Почему высокий риск?",
    "Куда ушли деньги?",
    "Откуда пришли средства?",
    "С кем связан?",
    "Возможна ошибка?",
    "Что проверить дальше?",
    "Когда сработал сигнал?",
    "Найди похожие операции",
  ];
  $("work").innerHTML =
    `<h3>Спросить о ${a.id}</h3><p class="muted">Локальная модель распознаёт тему по примерам вопросов. Ответ собирается из фактов по счёту. Проверяйте черновик по ID.</p>
 <div class="row chips">${questions.map((q, i) => `<button data-q="${i}">${q}</button>`).join("")}</div><div id="answers" aria-live="polite"></div>
 <form id="ask" class="row"><input id="question" required maxlength="260" placeholder="Вопрос о счёте" autocomplete="off"><button class="primary">Спросить</button></form>
 <details class="box"><summary>Расширенная справка · локальная LLM</summary><p>Если браузер поддерживает встроенную языковую модель, можно получить второй черновик по обезличенным признакам. Может понадобиться загрузка модели браузером.</p><button id="nano">Создать черновик</button><p id="draft"></p></details>`;
  const x = a.all[0],
    links = d.paths.filter((p) =>
      p.route.some((o) => o.a === a.id || o.b === a.id),
    );
  const brief = (arr) =>
    [...arr]
      .sort((a, b) => b.m - a.m)
      .slice(0, 4)
      .map((o) => o.id + " · " + o.a + " → " + o.b + " · " + money(o.m))
      .join(" / ") || "Переводов нет.";
  const reply = (q) => {
    const k = /похож|аналог|сходств|схож/i.test(q) ? "similar" : intent(q),
      cf = alternative(d, x);
    const time = session.history.get(a.id)?.find((v) => v.score >= 70);
    const text =
      {
        similar: coachText(x),
        risk: a.score + "/100 по операции " + x.id + ". " + x.why.join(". "),
        money:
          "Всего отправлено " +
          money(total(a.out)) +
          ". Крупнейшие переводы · " +
          brief(a.out),
        in:
          "Всего получено " +
          money(total(a.in)) +
          ". Крупнейшие поступления · " +
          brief(a.in),
        links:
          "Контрагентов — " +
          a.links.size +
          ". " +
          [...a.links].slice(0, 10).join(", ") +
          ". " +
          (links.length
            ? "Связанный маршрут · " +
              links[0].route.map((o) => o.id).join(" → ")
            : "Пример · " + x.id),
        other: x.id + " · " + [...cf.points, ...cf.cautions].join(" "),
        check:
          "Начните с " +
          x.id +
          ". " +
          (links.length
            ? "Сверьте назначение и получателей по " +
              links[0].route.map((o) => o.id).join(", ") +
              "."
            : "Проверьте документы по переводу и привычные суммы отправителя.") +
          " " +
          cf.points[0],
        time: time
          ? time.ops[0].date +
            " · " +
            time.ops[0].id +
            " · " +
            time.score +
            "/100"
          : session.complete.has(a.id)
            ? "В хронологии порог не достигнут."
            : "Сначала откройте хронологию и дождитесь пересчёта.",
      }[k] || "Не удалось определить тему. Выберите вопрос выше.";
    $("answers").insertAdjacentHTML(
      "afterbegin",
      '<div class="reason"><b>' +
        esc(q) +
        "</b><p>Черновик для аналитика · " +
        esc(text) +
        "</p></div>",
    );
    $("question").value = "";
  };
  $("ask").onsubmit = (e) => {
    e.preventDefault();
    reply($("question").value);
  };
  $("work")
    .querySelectorAll("[data-q]")
    .forEach((btn) => (btn.onclick = () => reply(questions[btn.dataset.q])));
  $("nano").onclick = async () => {
    const msg = $("draft"),
      btn = $("nano");
    if (!globalThis.LanguageModel) {
      msg.textContent =
        "Встроенная LLM недоступна в этом браузере. Локальный помощник выше работает без неё.";
      return;
    }
    btn.disabled = true;
    msg.textContent = "Подготовка локальной модели…";
    let lm;
    try {
      const ops = a.all.slice(0, 3);
      const facts = ops.map((o, i) => ({
        ref: "TX" + (i + 1),
        score: o.score,
        flags: [...o.signals.keys()],
        direction: o.a === a.id ? "out" : "in",
      }));
      lm = await LanguageModel.create();
      const text = await lm.prompt(
        "Draft a short analyst note in Russian. Mention TX1 and suggest one verification step. Use only supplied facts, avoid accusations. route=linked transfers, via=transit, pool=collection. " +
          JSON.stringify({
            ops: facts,
            neighbors: a.links.size,
            paths: links.length,
          }),
      );
      msg.textContent =
        "Черновик ИИ · " +
        ops.map((o, i) => "TX" + (i + 1) + " = " + o.id).join(", ") +
        ". " +
        text;
    } catch {
      msg.textContent =
        "Не удалось запустить встроенную LLM. Проверьте поддержку модели и доступ к ней.";
    } finally {
      lm?.destroy();
      btn.disabled = false;
    }
  };
  reply(questions[0]);
}
function explore() {
  $("left").innerHTML =
    '<div class="pad"><div class="row modes"><button id="heat">Тепловая карта</button><button id="nodes">Центральность</button><button id="ml">Isolation Forest</button></div><div id="panel"></div></div>';
  function swap(key, fn) {
    $(key).onclick = () => {
      for (let id of ["heat", "nodes", "ml"])
        $(id).className = key === id ? "active" : "";
      fn();
    };
  }
  swap("heat", heatmap);
  swap("nodes", ranking);
  swap("ml", machine);
  $("heat").click();
}
function heatmap() {
  $("panel").innerHTML =
    '<h3>Активность по дням недели и часам</h3><div class="row"><select aria-label="Уровень риска" id="riskOnly"><option>От 70 баллов</option><option>Все операции</option></select><select aria-label="Канал" id="channel"><option>Все каналы</option></select></div><div id="matrix" class="scroll"></div><p class="muted">Темнее — меньше переводов. Нажмите ячейку для разбора. Время указано как в CSV.</p><div id="volumes"></div>';
  const channels = [...new Set(d.rows.map((o) => o.ch))];
  channels.forEach((c) => $("channel").add(new Option(c, c)));
  const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  $("riskOnly").onchange = $("channel").onchange = () => {
    const buckets = Array.from({ length: 168 }, () => []);
    const rows = d.rank.filter(
      (o) =>
        ($("riskOnly").selectedIndex || o.score >= 70) &&
        (!$("channel").selectedIndex || o.ch === $("channel").value),
    );
    for (let o of rows)
      buckets[((new Date(o.t).getUTCDay() + 6) % 7) * 24 + o.h].push(o);
    const max = Math.max(...buckets.map((v) => v.length));
    $("matrix").innerHTML =
      '<div class="heat"><span></span>' +
      Array.from({ length: 24 }, (_, i) => "<small>" + i + "</small>").join(
        "",
      ) +
      buckets
        .map(
          (v, i) =>
            (i % 24 === 0 ? "<small>" + days[i / 24] + "</small>" : "") +
            `<button ${!v.length ? "disabled" : ""} aria-label="${days[Math.floor(i / 24)]} ${i % 24} ч, операций ${v.length}" style="background:rgba(55,209,179,${v.length ? 0.18 + (0.82 * v.length) / max : 0.05});color:${v.length > max * 0.48 ? "#081e22" : "#e1fffa"}" data-b="${i}">${v.length || ""}</button>`,
        )
        .join("") +
      "</div>";
    $("volumes").innerHTML =
      '<div class="metrics">' +
      stat("Переводы", rows.length) +
      stat("Оборот", money(total(rows))) +
      stat("Максимум в ячейке", max) +
      "</div>";
    $("matrix")
      .querySelectorAll("button")
      .forEach(
        (b) =>
          (b.onclick = () => {
            $("matrix").querySelector(".picked")?.classList.remove("picked");
            b.classList.add("picked");
            const i = +b.dataset.b;
            $("right").innerHTML =
              "<h2>" +
              days[Math.floor(i / 24)] +
              " · " +
              (i % 24) +
              ":00–" +
              (i % 24) +
              ":59</h2>" +
              buckets[i]
                .map(
                  (o) =>
                    `<button class="route" onclick="findTx('${o.id}')">${o.id} · ${money(o.m)} · ${o.score}/100<br><small>${o.date} · ${esc(o.ch)}</small></button>`,
                )
                .join("");
          }),
      );
    if (max)
      $("matrix")
        .querySelector(
          '[data-b="' + buckets.findIndex((b) => b.length === max) + '"]',
        )
        .click();
    else $("right").textContent = "Для этого фильтра нет операций.";
  };
  $("channel").onchange();
}
function ranking() {
  $("panel").innerHTML =
    '<h3>Какие счета соединяют сеть?</h3><div class="row"><select id="scope" aria-label="Сеть"><option>Риск от 70</option><option>Все связи</option></select><select aria-label="Метрика" id="measure"><option value="between">Посредничество</option><option value="dc">Степень</option><option value="pr">PageRank</option></select></div><div id="rank"></div>';
  $("scope").onchange = $("measure").onchange = () => {
    const data = central(!$("scope").selectedIndex)
      .filter((x) => x.degree)
      .sort(
        (a, b) =>
          b[$("measure").value] - a[$("measure").value] || b.degree - a.degree,
      );
    $("rank").innerHTML =
      '<div class="scroll"><table><thead><tr><th>Счёт</th><th>Связи</th><th>Посредничество</th><th>Степень</th><th>PageRank</th></tr></thead><tbody>' +
      data
        .map(
          (x) =>
            `<tr onclick="jump('${x.id}')"><td>${x.id}</td><td>${x.degree}</td><td>${fmt(x.between)}</td><td>${fmt(100 * x.dc)}%</td><td>${(x.pr * 100).toFixed(3)}%</td></tr>`,
        )
        .join("") +
      "</tbody></table></div>";
    $("right").innerHTML =
      '<h2>Роль в графе</h2><p>Посредничество — сумма долей кратчайших направленных путей через узел.</p><p>Степень — доля прямых контрагентов среди остальных счетов файла.</p><p>PageRank учитывает входящие связи и важность источников. Коэффициент затухания 0,85.</p><p class="soft">Центральность не доказывает вину. Повторные стрелки объединены. Показаны только узлы со связями.</p>' +
      (data.length
        ? `<button class="wide primary" onclick="openGraph('${data[0].id}',-1)">Граф · ${data[0].id}</button>`
        : "Нет связей");
  };
  $("measure").onchange();
}
function machine() {
  const scores = model();
  if (!scores.size) {
    $("panel").textContent = "Нужно минимум три операции.";
    $("right").textContent = "Загрузите больше строк.";
    return;
  }
  const rank = [...d.rows].sort((a, b) => scores.get(b.id) - scores.get(a.id));
  $("panel").innerHTML =
    '<h3>Где правила и модель расходятся?</h3><div class="metrics">' +
    stat(
      "Только модель",
      rank.filter((o) => scores.get(o.id) >= 60 && o.score < 70).length,
    ) +
    stat(
      "Оба метода",
      rank.filter((o) => scores.get(o.id) >= 60 && o.score >= 70).length,
    ) +
    stat(
      "Только правила",
      rank.filter((o) => scores.get(o.id) < 60 && o.score >= 70).length,
    ) +
    '</div><div class="row"><select id="diff" aria-label="Сравнение"><option>Все по необычности</option><option>Только модель</option><option>Только правила</option><option>Оба метода</option></select></div><div id="mlrows"></div>';
  $("diff").onchange = () => {
    const rows = rank.filter(
      (x) =>
        !$("diff").selectedIndex ||
        $("diff").selectedIndex ===
          Number(scores.get(x.id) >= 60) + 2 * Number(x.score >= 70),
    );
    $("mlrows").innerHTML =
      "<p>" +
      rows.length +
      ' операций</p><div class="scroll"><table><thead><tr><th>ID</th><th>Модель</th><th>Правила</th><th>Сумма</th></tr></thead><tbody>' +
      rows
        .map(
          (x) =>
            `<tr onclick="findTx('${x.id}')"><td>${x.id}</td><td>${fmt(scores.get(x.id))}</td><td>${badge(x.score)}</td><td>${money(x.m)}</td></tr>`,
        )
        .join("") +
      "</tbody></table></div>";
  };
  $("diff").onchange();
  $("right").innerHTML =
    '<h2>Isolation Forest</h2><p>80 деревьев ищут операции, которые легко отделить от остальных. Для каждого дерева выбираем до 256 строк.</p><p>Признаки — сумма, возраст счёта, время суток, частота переводов, число отправителей, отклонение от медианы и знакомый получатель.</p><p class="soft">Модель ≥ 60 · правила ≥ 70. Порог модели экспериментальный. Индекс не является вероятностью и не меняет results.csv.</p><small>Без меток жюри нельзя оценить, насколько полезны дополнительные сигналы. На маленькой выборке результат нестабилен.</small>';
}
