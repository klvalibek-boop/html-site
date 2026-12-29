// Weighted nearest neighbours. The review priority and the submission score are independent.
function createCoach(data) {
  const byId = new Map(data.rows.map((x) => [x.id, x]));
  const labels = new Map(),
    vectors = new Map();
  const clamp = (n) => Math.min(1, Math.max(0, n));
  for (const x of data.rows) {
    const out = data.accounts.get(x.a).out.filter((y) => y.t < x.t);
    const amounts = out.map((y) => y.m).sort((a, b) => a - b),
      n = out.length;
    const base = n ? (amounts[(n - 1) >> 1] + amounts[n >> 1]) / 2 : null;
    const burst = out.filter((y) => x.t - y.t <= 1200000).length;
    const sources = new Set(
      data.accounts
        .get(x.b)
        .in.filter((y) => y.t <= x.t && x.t - y.t <= 3600000)
        .map((y) => y.a),
    ).size;
    const t = ((x.h + Number(x.date.slice(14, 16)) / 60) * Math.PI) / 12;
    vectors.set(x.id, [
      clamp(Math.log10(1 + x.m) / 7),
      base ? clamp((Math.log10(x.m / base) + 1) / 3) : 0,
      Number(!base),
      Number(out.some((y) => y.b === x.b)),
      clamp(burst / 5),
      clamp((sources - 1) / 5),
      Math.cos(t) / 2,
      Math.sin(t) / 2,
      ...["route", "pool", "via", "limit", "burst"].map((k) =>
        Number(x.signals.has(k)),
      ),
    ]);
  }
  const weights = [3, 2, 0.5, 0.7, 2, 2, 0.6, 0.6, 3, 3, 2, 2, 2];
  function distance(a, b) {
    const v = vectors.get(a),
      u = vectors.get(b);
    return Math.sqrt(
      v.reduce((s, z, i) => s + weights[i] * (z - u[i]) ** 2, 0),
    );
  }
  function nearest(id, training = false) {
    const ids = training ? labels.keys() : byId.keys();
    return [...ids]
      .filter((k) => k !== id)
      .map((k) => ({
        x: byId.get(k),
        dist: distance(id, k),
        label: labels.get(k),
      }))
      .sort((a, b) => a.dist - b.dist || a.x.id.localeCompare(b.x.id))
      .slice(0, 5);
  }
  function predict(id) {
    const counts = [0, 0];
    for (const [k, v] of labels) if (id !== k) counts[v]++;
    if (Math.min(...counts) < 2) return null;
    const near = nearest(id, true);
    const votes = near.map((o) => 1 / (0.05 + o.dist ** 2));
    const share =
      near.reduce((s, o, i) => s + o.label * votes[i], 0) /
      votes.reduce((s, v) => s + v, 0);
    return { near, share, distant: near[0].dist > 1.35 };
  }
  function teach(id, v) {
    if (!byId.has(id) || ![0, 1, null].includes(v))
      throw Error("Проверьте ID и метку");
    if (v === null) labels.delete(id);
    else labels.set(id, v);
  }
  function restore(raw) {
    const rows = raw
      .trim()
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/);
    if (rows.shift() !== "transaction_id,review")
      throw Error("Ожидаются колонки transaction_id,review");
    const seen = new Map();
    for (const line of rows) {
      const [id, v, ...extra] = line.split(",");
      if (
        extra.length ||
        !byId.has(id) ||
        seen.has(id) ||
        !["0", "1"].includes(v)
      )
        throw Error("Проверьте ID, повторы и метки 0 или 1");
      seen.set(id, +v);
    }
    if (!seen.size) throw Error("В файле нет примеров");
    for (const [id, v] of seen) teach(id, v);
  }
  function explain(a, b) {
    const parts = [];
    for (const [k, desc] of Object.entries({
      route: "в маршруте",
      pool: "сбор и вывод",
      limit: "около порога",
      via: "транзит",
      burst: "серия",
    }))
      if (a.signals.has(k) && b.signals.has(k)) parts.push(desc);
    if (Math.max(a.m, b.m) <= 1.25 * Math.min(a.m, b.m))
      parts.push("суммы отличаются до 25%");
    if (Math.min(Math.abs(a.h - b.h), 24 - Math.abs(a.h - b.h)) <= 1)
      parts.push("близкие часы");
    if (vectors.get(a.id)[3] && vectors.get(b.id)[3])
      parts.push("повторный адресат");
    return (
      parts.slice(0, 2).join(" · ") || "ближайший по совокупности признаков"
    );
  }
  return {
    labels,
    byId,
    predict,
    nearest,
    teach,
    restore,
    explain,
    exportCSV: () =>
      [
        "transaction_id,review",
        ...[...labels].map(([k, v]) => k + "," + v),
      ].join("\n") + "\n",
  };
}
if (typeof module !== "undefined") module.exports = { createCoach };
function coach() {
  return (session.coach ??= createCoach(d));
}
function coachText(x) {
  const c = coach(),
    score = model().get(x.id),
    p = c.predict(x.id),
    near = c.nearest(x.id).slice(0, 3);
  return (
    x.id +
    " · " +
    (score === undefined
      ? "Для Isolation Forest нужно три операции."
      : "Необычность " + score + "/100 по Isolation Forest. ") +
    (p && !p.distant
      ? "За проверку отдано " +
        Math.round(100 * p.share) +
        "% веса голосов по вашим примерам. "
      : "") +
    (near.length
      ? "Ближайшие операции в файле — " +
        near.map((o) => o.x.id + " (" + c.explain(x, o.x) + ")").join(", ") +
        "."
      : "Других операций нет.")
  );
}
function openCoach(id) {
  session.coachID = id;
  go(10);
  $(innerWidth<=960?"right":"tabs").scrollIntoView();
}
function coachPanel() {
  const c = coach(),
    ml = model(),
    count = [0, 0];
  for (const v of c.labels.values()) count[v]++;
  const ready = Math.min(...count) >= 2;
  const x = c.byId.get(session.coachID) || d.paths[0]?.route[0] || d.rank[0];
  session.coachID = x.id;
  const forecast = c.predict(x.id);
  const modes = ["Необычные", "По вашим примерам", "Мои метки"];
  const mode = session.coachMode ?? 0;
  let queue = d.rows.map((o) => ({
    x: o,
    score: ml.get(o.id) ?? 0,
    label: c.labels.get(o.id),
  }));
  if (mode === 0)
    queue = queue
      .filter((o) => o.label === undefined)
      .sort((a, b) => b.score - a.score);
  if (mode === 1)
    queue = queue
      .filter((o) => o.label === undefined)
      .map((o) => ({ ...o, p: c.predict(o.x.id) }))
      .filter((o) => o.p && !o.p.distant)
      .sort((a, b) => b.p.share - a.p.share);
  if (mode === 2) queue = queue.filter((o) => o.label !== undefined);
  const names = ["Обычная", "На проверку"];
  const link = (o, info, extra = "") =>
    `<button class="route ${x.id === o.id ? "active" : ""}" onclick="openCoach('${o.id}')"><b>${o.id}</b> · ${money(o.m)} · ${info}<br><small>${o.a} → ${o.b} ${extra}</small></button>`;
  $("left").innerHTML = `<div class="pad"><h2>Обучение на ваших примерах</h2>
    <p>Выберите перевод. Отметьте хотя бы две обычные операции и две для проверки. Модель обновится после каждой метки.</p>
    <div class="flow"><div><small>Обычные</small><b>${count[0]}</b></div><div><small>На проверку</small><b>${count[1]}</b></div><div><small>Модель k-NN</small><b>${ready ? "Обучена" : "Сбор примеров"}</b></div></div>
    <div class="row"><form id="lookup"><input aria-label="ID операции" placeholder="ID операции" required><button>Найти</button></form>
    <button id="exportCoach" ${c.labels.size ? "" : "disabled"}>Сохранить метки</button><button id="importCoach">Загрузить метки</button><input id="coachFile" type="file" accept=".csv" hidden></div>
    <p id="coachInfo" role="status" class="muted">Метки действуют до обновления страницы или смены файла. Загружайте их только для того же набора. При совпадении ID новая метка заменит старую.</p>
    <div class="row">${modes.map((v, i) => `<button class="${mode === i ? "primary" : ""}" onclick="session.coachMode=${i};coachPanel()"${i === 1 && !ready ? " disabled" : ""}>${v}</button>`).join("")}</div>
    <p>${["Isolation Forest · сначала самые необычные. Порог модели 60.", "Сначала более похожие на примеры для проверки. Далёкие случаи исключены.", "Выберите перевод, чтобы изменить или снять метку."][mode]} Всего ${queue.length}.</p>
    <div class="changes">${queue.map((o) => link(o.x, mode === 2 ? names[o.label] : mode === 1 ? Math.round(o.p.share * 100) + "% веса за проверку" : ml.size ? "Необычность " + o.score + "/100" : "Мало данных")).join("")}</div>
    <details><summary>Как работает обучение</summary><p>Метод ближайших соседей сравнивает суммы, отклонение от медианы, наличие истории, знакомство с получателем, активность обеих сторон, время и пять сигналов правил. Ближайшие примеры получают больший вес. Голосуют до пяти соседей. Сам перевод исключён. Метки отражают мнение аналитика и могут содержать ошибки.</p><p>Модель использует связи за весь период. Результат не является вероятностью мошенничества. Конкурсный results.csv остаётся прежним.</p></details></div>`;
  const peers = forecast ? forecast.near : c.nearest(x.id);
  $("right").innerHTML =
    `<div class="row"><h2>${x.id}</h2>${badge(x.score)}</div><p>${x.date} · ${money(x.m)}<br>${x.a} → ${x.b}</p>
  <small>Isolation Forest · ${ml.has(x.id) ? ml.get(x.id) + "/100 по необычности" : "недостаточно данных"}</small>
  <div class="box"><b>Черновик для аналитика</b><p>${forecast ? (forecast.distant ? "Слишком мало сходства с изученными примерами." : Math.round(100 * forecast.share) + "% веса голосов за проверку. Это сходство с вашими примерами, не вероятность мошенничества.") : "Для подсказки нужны две метки каждого типа без учёта выбранной операции."}</p>${x.why.map(esc).join("<br>")}</div>
  <div class="row">${names.map((v, i) => `<button class="${c.labels.get(x.id) === i ? "primary" : ""}" onclick="teachCurrent(${i})">${v}</button>`).join("")}${c.labels.has(x.id) ? '<button onclick="teachCurrent(null)">Снять метку</button>' : ""}</div>
  <button class="wide" onclick="findTx('${x.id}')">Открыть операцию</button>
  <h3>${forecast ? "Соседи для голосования" : "Ближайшие операции"}</h3>
  ${peers.map((o) => link(o.x, names[o.label] || "Без метки", "<br>" + c.explain(x, o.x))).join("") || "Других операций нет."}`;
  $("lookup").onsubmit = (e) => {
    e.preventDefault();
    const id = e.target.querySelector("input").value.trim();
    if (c.byId.has(id)) openCoach(id);
    else $("coachInfo").textContent = "Такого ID нет в файле.";
  };
  $("exportCoach").onclick = () => save("review.csv", c.exportCSV());
  $("importCoach").onclick = () => $("coachFile").click();
  $("coachFile").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    e.target.value = "";
    try {
      const raw = await f.text();
      if (tab !== 10 || c !== session.coach) return;
      c.restore(raw);
      session.coachMode = 2;
      coachPanel();
      $("coachInfo").textContent = "Загружено. Всего меток — " + c.labels.size;
    } catch (err) {
      if (tab === 10 && c === session.coach)
        $("coachInfo").textContent = err.message;
    }
  };
}
function teachCurrent(value) {
  const c = coach();
  c.teach(session.coachID, value);
  if (session.coachMode === 1 && !c.predict(session.coachID) && value === null)
    session.coachMode = 0;
  coachPanel();
}
