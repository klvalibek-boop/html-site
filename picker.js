// Scope the entire dashboard to selected rows while keeping the source dataset intact.
let originalFile,
  pickedIDs = new Set();
function rememberFile(data, name) {
  originalFile = { data, name, marked, session, chosen };
  pickedIDs = new Set();
}
function updateScope() {
  const partial = d !== originalFile.data;
  $("scopeNote").hidden = !partial;
  $("scopeText").textContent = partial
    ? "Выборка · " +
      d.rows.length +
      " из " +
      originalFile.data.rows.length +
      ". Оценки пересчитаны по выбранным строкам."
    : "";
  $("pickButton").textContent = partial ? "Изменить выбор" : "Выбрать операции";
  $("exportFull").textContent = partial
    ? "results.csv · весь файл"
    : "Скачать results.csv";
}
function fullScope() {
  if (d === originalFile.data) return;
  load(originalFile.data, originalFile.name, true);
}
function pickDialog() {
  const data = originalFile.data,
    dialog = $("picker"),
    stage = new Set(pickedIDs);
  let offset = 0,
    list = data.rows;
  const size = 25,
    knownIDs = new Set(data.rows.map((x) => x.id.toLowerCase()));
  $("pickSearch").value = "";
  $("pickRisk").value = "all";
  $("onlyPicked").checked = false;
  function update() {
    $("pickCount").textContent =
      "Выбрано " + stage.size + " из " + data.rows.length;
    $("applyPick").disabled = !stage.size;
    $("pickAll").disabled = !list.length;
    $("pickAll").textContent = "Выбрать найденные · " + list.length;
  }
  function render(reset = false) {
    if (reset) offset = 0;
    const words = $("pickSearch")
      .value.trim()
      .toLowerCase()
      .split(/[\s,;]+/)
      .filter(Boolean);
    const ids =
      words.length > 1 && words.every((v) => knownIDs.has(v))
        ? new Set(words)
        : null;
    list = data.rows.filter((x) => {
      if ($("onlyPicked").checked && !stage.has(x.id)) return false;
      if (
        $("pickRisk").value !== "all" &&
        level(x.score) !== +$("pickRisk").value
      )
        return false;
      if (ids) return ids.has(x.id.toLowerCase());
      const text = [x.id, x.a, x.b, x.date, x.m, x.city, x.ch]
        .join(" ")
        .toLowerCase();
      return words.every((w) => text.includes(w));
    });
    offset = Math.max(
      0,
      Math.min(offset, Math.floor((list.length - 1) / size) * size),
    );
    $("pickList").innerHTML =
      list
        .slice(offset, offset + size)
        .map(
          (x, i) =>
            `<label class="pickRow"><input type="checkbox" data-n="${i}" ${stage.has(x.id) ? "checked" : ""}><span><b>${x.id}</b> · ${money(x.m)}<br>${x.a} → ${x.b}<br><small>${x.date} · ${esc(x.city)}</small></span>${badge(x.score)}</label>`,
        )
        .join("") || "<p>Нет совпадений. Измените фильтр.</p>";
    $("pickPage").textContent =
      (list.length ? offset + 1 : 0) +
      "–" +
      Math.min(offset + size, list.length) +
      " из " +
      list.length;
    $("pickBack").disabled = !offset;
    $("pickNext").disabled = offset + size >= list.length;
    if (reset) $("pickList").scrollTop = 0;
    update();
  }
  $("pickList").onchange = (e) => {
    const x = list[offset + Number(e.target.dataset.n)];
    if (e.target.checked) stage.add(x.id);
    else stage.delete(x.id);
    if ($("onlyPicked").checked) render();
    else update();
  };
  $("pickSearch").oninput =
    $("pickRisk").onchange =
    $("onlyPicked").onchange =
      () => render(true);
  $("pickBack").onclick = () => {
    offset -= size;
    render();
    $("pickList").scrollTop = 0;
  };
  $("pickNext").onclick = () => {
    offset += size;
    render();
    $("pickList").scrollTop = 0;
  };
  $("pickAll").onclick = () => {
    for (const x of list) stage.add(x.id);
    render();
  };
  $("pickNone").onclick = () => {
    stage.clear();
    $("onlyPicked").checked = false;
    render(true);
  };
  $("applyPick").onclick = () => {
    if (!stage.size) return;
    pickedIDs = stage;
    if (stage.size === data.rows.length) {
      fullScope();
      go(1);
    } else {
      if (d === data) Object.assign(originalFile, { marked, session, chosen });
      load(
        analyze(data.rows.filter((o) => stage.has(o.id))),
        originalFile.name,
        true,
      );
      go(1);
    }
    dialog.close();
    $("scopeNote").hidden
      ? $("tabs").scrollIntoView()
      : $("scopeNote").scrollIntoView();
  };
  render(true);
  dialog.showModal();
}
