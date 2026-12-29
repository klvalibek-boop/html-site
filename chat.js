function openTraceChat() {
  let dialog = document.getElementById("traceChat");
  if (dialog?.source !== d) {
    dialog?.remove();
    dialog = null;
  }
  if (!dialog) {
    dialog = document.createElement("dialog");
    dialog.id = "traceChat";
    dialog.source = d;
    dialog.setAttribute("aria-label", "Ассистент TRACE");
    dialog.innerHTML = `<section class="chatShell"><div class="row"><h2>TRACE AI</h2><button class="push" id="clearTalk">Очистить</button><button aria-label="Закрыть" id="closeTalk">✕</button></div>
  <div class="row"><select aria-label="Режим чата" id="topicMode"><option value="trace">Вопросы о TRACE и переводах</option><option value="general">Общий чат · модель браузера</option></select></div>
  <small id="talkInfo"></small><div id="talkLog" role="log" aria-live="polite"></div>
  <div id="examples"></div>
  <form id="talkForm"><input id="talkQuestion" placeholder="Напишите вопрос…" aria-label="Ваш вопрос" maxlength="500" autocomplete="off" required><button class="primary">Отправить</button></form>
  <small>Черновик для проверки. Не вводите личные данные, пароли и номера карт.</small></section>`;
    document.body.append(dialog);
    const el = (id) => dialog.querySelector("#" + id);
    const log = el("talkLog"),
      form = el("talkForm"),
      field = el("talkQuestion"),
      mode = el("topicMode");
    let cancelRequest = null;
    let context = null,
      llm,
      generation = 0;
    function say(text, user = false, actions = [], source = "") {
      const box = document.createElement("div");
      box.className = user ? "outgoing" : "incoming";
      if (source) {
        const tag = document.createElement("small");
        tag.textContent = source;
        box.append(tag);
      }
      const p = document.createElement("div");
      p.textContent = text;
      box.append(p);
      for (const [label, fn] of actions) {
        const b = document.createElement("button");
        b.textContent = label;
        b.onclick = () => {
          dialog.close();
          fn();
        };
        box.append(b);
      }
      while (log.children.length >= 60) log.firstElementChild.remove();
      log.append(box);
      log.scrollTop = log.scrollHeight;
    }
    function busy(flag) {
      form.querySelector("button").disabled = flag;
      el("examples")
        .querySelectorAll("button")
        .forEach((b) => (b.disabled = flag));
      log.setAttribute("aria-busy", String(flag));
    }
    function reset() {
      generation++;
      cancelRequest?.abort();
      llm?.destroy();
      llm = null;
      context = null;
      field.value = "";
      log.replaceChildren();
      busy(false);
      const general = mode.value === "general";
      el("talkInfo").textContent = general
        ? "Только на устройстве. CSV не подключён. Может потребоваться загрузка модели."
        : "API получает индексы фрагментов вопроса. Переводы и расчёты остаются в браузере.";
      say(
        general
          ? globalThis.LanguageModel
            ? "Задайте общий вопрос. Браузер проверит доступность языковой модели."
            : "Здесь нет встроенной языковой модели. Для вопросов о переводах выберите первый режим."
          : "Я помогу разобраться в переводах и оценках риска. Спросите о файле или укажите ID операции либо счёта. Сейчас открыт " +
              document.getElementById("source").textContent +
              ".",
      );
      el("examples").hidden = false;
      el("examples").replaceChildren();
      const top = d.paths[0]?.route[0] || d.rank[0];
      if (!general)
        for (const q of [
          "Что такое дроп?",
          "Сколько подозрительных переводов?",
          "Куда ушли деньги по " + top.id + "?",
          "Как работает ИИ?",
        ]) {
          const b = document.createElement("button");
          b.textContent = q;
          b.onclick = () => ask(q);
          el("examples").append(b);
        }
    }
    async function ask(q) {
      q = q.trim();
      if (!q || form.querySelector("button").disabled) return;
      if (/\d(?:[ -]?\d){11,}/.test(q)) {
        say(
          "Уберите длинные номера. Для примера используйте только вымышленные ID.",
        );
        return;
      }
      const current = generation;
      cancelRequest = new AbortController();
      field.value = "";
      say(q, true);
      el("examples").hidden = true;
      busy(true);
      const waiting = document.createElement("small");
      waiting.textContent = "Готовлю ответ…";
      log.append(waiting);
      log.scrollTop = log.scrollHeight;
      try {
        if (mode.value === "general") {
          if (!globalThis.LanguageModel) throw Error("no local model");
          if (!llm) {
            const m = await LanguageModel.create({
              initialPrompts: [
                {
                  role: "system",
                  content:
                    "Отвечай по-русски кратко. У тебя нет доступа к транзакциям, счетам и действиям банка. Не запрашивай персональные данные и не выдавай себя за банк.",
                },
              ],
            });
            if (current !== generation) {
              m.destroy();
              return;
            }
            llm = m;
          }
          const answer = await llm.prompt(q, { signal: cancelRequest.signal });
          if (current === generation)
            say(answer, false, [], "Модель браузера · черновик");
          return;
        }
        const normalized = q.toLowerCase();
        const tokens =
          normalized
            .match(/[\p{L}\d_][\p{L}\d_.-]*/gu)
            ?.map((w) => w.replace(/\.+$/, "")) || [];
        const tx = d.rows.find((x) => tokens.includes(x.id.toLowerCase())),
          acc = d.list.find((a) => tokens.includes(a.id.toLowerCase()));
        if (!tx && !acc && tokens.some((t) => /^(acc|t)\d+$/.test(t))) {
          say("Такого ID нет в текущем файле. Проверьте номер.");
          return;
        }
        const features = traceTopics.encode(
          normalized.replace(/\b(?:acc|t)\d+\b/gi, ""),
        );
        let topic = traceTopics.predict(features),
          via = "Локальный классификатор";
        if (location.protocol === "https:" || location.protocol === "http:") {
          const controller = cancelRequest;
          const timeout = setTimeout(() => controller.abort(), 220);
          try {
            const r = await fetch("/api/intent", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ features }),
              signal: controller.signal,
            });
            if (r.ok) {
              const v = await r.json();
              if (
                v.model === "trace-ru-tfidf-v1" &&
                [...traceTopics.names, "unknown"].includes(v.topic)
              ) {
                topic = v.topic;
                via = "ML API · TRACE";
              }
            }
          } catch {
          } finally {
            clearTimeout(timeout);
          }
        }
        if (current !== generation) return;
        if (tx || acc) context = tx || acc;
        if (/похож|аналогич|сходств/.test(normalized)) topic = "similar";
        else if (/куда уш|куда пош|маршрут|цепочк|граф связ/.test(normalized))
          topic = "route";
        else if (
          /почему|причин/.test(normalized) &&
          context &&
          !["fraud", "status", "error", "safety"].includes(topic)
        )
          topic = "why";
        if (
          (tx || acc) &&
          !["similar", "route", "account", "why"].includes(topic)
        )
          topic = tx ? "why" : "account";
        const response = traceAnswer(topic, context);
        if (response.next) context = response.next;
        say(response.text, false, response.actions, via + " · черновик");
      } catch {
        if (current === generation)
          say(
            mode.value === "general"
              ? "Модель браузера недоступна. Переключитесь на режим TRACE, чтобы задать вопрос о переводах."
              : "Не получилось обработать вопрос. Попробуйте указать ID операции.",
          );
      } finally {
        waiting.remove();
        if (current === generation) busy(false);
      }
    }
    form.onsubmit = (e) => {
      e.preventDefault();
      ask(field.value);
    };
    const resize = () => {
      if (dialog.open) {
        dialog.style.setProperty(
          "--visible",
          Math.round(window.visualViewport?.height || innerHeight) + "px",
        );
        log.scrollTop = log.scrollHeight;
      }
    };
    dialog.onclose = () => {
      window.visualViewport?.removeEventListener("resize", resize);
      generation++;
      cancelRequest?.abort();
      busy(false);
    };
    dialog.disposeChat = () => {
      generation++;
      cancelRequest?.abort();
      llm?.destroy();
      dialog.close();
      dialog.remove();
    };
    dialog.fitChat = () => {
      window.visualViewport?.addEventListener("resize", resize);
      resize();
    };
    if (!globalThis.LanguageModel) mode.options[1].disabled = true;
    el("closeTalk").onclick = () => dialog.close();
    el("clearTalk").onclick = reset;
    mode.onchange = reset;
    reset();
  }
  dialog.showModal();
  dialog.fitChat();
  if (innerWidth > 700) dialog.querySelector("#talkQuestion").focus();
}
function traceAnswer(topic, context) {
  const high = d.rank.filter((o) => o.score >= 70);
  const actions = [];
  let text, next;
  const txButton = (x) => actions.push(["Открыть " + x.id, () => findTx(x.id)]);
  const section = (label, i) => actions.push([label, () => go(i)]);
  const known = {
    phishing:
      "Фишинг — обман через поддельные письма, сообщения или сайты. Целью может быть получение пароля или кода подтверждения.",
    status:
      "TRACE работает с вымышленными операциями. Проверить статус реального платежа, отменить перевод или снять ограничение здесь нельзя. Обратитесь в поддержку своего банка через его приложение.",
    safety:
      "Не сообщайте коды и пароли в чате или по телефону. Свяжитесь с банком самостоятельно через знакомое официальное приложение.",
    fees: "В учебном файле нет банковских тарифов и сведений о комиссиях. Разницу сумм между переводами нельзя автоматически считать комиссией.",
    error:
      "Пример ложной тревоги — крупная покупка после небольших ежедневных переводов. Сверьте назначение платежа и предыдущую историю. Высокая оценка не доказывает нарушение.",
    chain:
      "На графе каждый узел — счёт. Стрелки показывают направление средств. Зелёный цвет означает 0–39 баллов, жёлтый 40–69, красный 70–100.",
    hello:
      "Здравствуйте! Могу объяснить оценку, найти похожие операции или показать, куда ушли деньги. Введите номер перевода из таблицы.",
    project:
      "TRACE Lite команды aurateam помогает аналитику расследовать подозрительные переводы по учебному CSV. Решение принимает человек.",
    mule: "Дроп — человек, чей счёт используют для получения и дальнейшего перевода чужих средств. Быстрая пересылка денег может быть сигналом для проверки, но сама по себе не доказывает участие в мошенничестве.",
    split:
      "Дробление — разделение общей суммы на части. TRACE проверяет, не сходятся ли переводы от разных посредников у одного получателя и не повторяются ли суммы чуть ниже круглых порогов.",
    fraud:
      "Антифрод помогает обнаруживать необычные операции. TRACE смотрит на историю сумм, время и связи между счетами. Причины решений реального банка здесь недоступны.",
    risk: "Складываем до трёх самых сильных признаков, максимум 100. До 39 риск низкий, 40–69 средний, от 70 высокий. Это приоритет проверки. Счёт получает максимум по своим операциям.",
    learn:
      "Isolation Forest ищет необычные операции без разметки. k-NN учитывает ваши примеры. Для обучения отметьте хотя бы две обычные операции и две для проверки. В чате классификатор TF-IDF определяет тему по фрагментам слов. Оценки в results.csv считают отдельные правила.",
    quality:
      "У жюри закрытая разметка. Без неё нельзя достоверно назвать точность. В «Сверке» можно проверить результаты на собственных размеченных примерах.",
    upload:
      "Нажмите «Загрузить CSV» в шапке. Сохраните восемь заголовков исходной таблицы, уникальные ID, положительные суммы и даты в формате ГГГГ-ММ-ДД ЧЧ:ММ:СС. Загружайте только вымышленные данные.",
    privacy:
      "CSV обрабатывается в браузере. Для распознавания темы API получает номера знакомых фрагментов слов. По ним можно частично восстановить вопрос. Не вводите секреты. По кнопке «Очистить» история чата удаляется с экрана.",
    report:
      "Кнопка «Скачать results.csv» сохраняет ID и баллы всех переводов. Для отчёта по счёту откройте «Досье» и выберите нужный счёт.",
  };
  if (known[topic]) {
    text = known[topic];
    if (topic === "learn") section("Обучение ИИ", 10);
    if (topic === "quality") section("Сверка", 6);
    if (topic === "risk") section("Методика", 9);
    if (topic === "report") section("Досье", 7);
  } else if (topic === "summary") {
    text =
      "Операций — " +
      fmt(d.rows.length) +
      ", счетов — " +
      d.accounts.size +
      ". Сумма всех переводов — " +
      money(total(d.rows)) +
      ". Высокий риск у " +
      high.length +
      " операций.";
    section("Все операции", 1);
  } else if (topic === "max") {
    next = d.rows.reduce((a, b) => (a.m >= b.m ? a : b));
    text =
      next.id +
      " · " +
      money(next.m) +
      " · " +
      next.a +
      " → " +
      next.b +
      ". Риск " +
      next.score +
      "/100.";
    txButton(next);
  } else if (topic === "high") {
    text =
      "На проверку по порогу 70 попало " +
      high.length +
      " из " +
      d.rows.length +
      ". Подтверждения мошенничества нет.";
    if (high.length) {
      next = high[0];
      text +=
        " В начале очереди " +
        next.id +
        " · " +
        next.score +
        "/100. " +
        next.why.join(". ");
      txButton(next);
    }
    section("Очередь", 0);
  } else if (["why", "account", "similar", "route"].includes(topic)) {
    const item = context || d.paths[0]?.route[0] || d.rank[0],
      a = item.all ? item : null,
      x = a ? a.all[0] : item;
    next = item;
    if (topic === "similar") {
      text = coachText(x);
      actions.push(["Сравнить примеры", () => openCoach(x.id)]);
    } else if (topic === "route") {
      const i = d.paths.findIndex((p) =>
        p.route.some((o) => (a ? o.a === a.id || o.b === a.id : o === x)),
      );
      if (i < 0) {
        text =
          "Для " +
          item.id +
          " связанная цепочка не найдена. " +
          x.id +
          " · " +
          x.a +
          " → " +
          x.b +
          " · " +
          money(x.m);
        actions.push(["Связи", () => openGraph(a?.id || x.b, -1)]);
      } else {
        const p = d.paths[i],
          r = p.route,
          first = r[0],
          last = r.at(-1);
        text =
          "По данным файла " +
          first.id +
          " · " +
          first.a +
          " → " +
          first.b +
          " · " +
          money(first.m) +
          ". " +
          (p.split
            ? "Через " +
              p.arms.join(", ") +
              " на " +
              p.sink +
              " поступило " +
              money(total(r.filter((o) => o.b === p.sink))) +
              "."
            : "Путь " +
              [first.a, ...r.map((o) => o.b)].join(" → ") +
              ". Последний перевод " +
              last.id +
              " · " +
              money(last.m) +
              ".") +
          " Время — " +
          Math.floor((last.t - first.t) / 60000) +
          " мин. Связь предполагается по времени и суммам.";
        actions.push(["Показать маршрут", () => openGraph(first.b, i)]);
      }
    } else {
      text =
        (a
          ? a.id +
            " · получено " +
            money(total(a.in)) +
            ", отправлено " +
            money(total(a.out)) +
            ". Максимальный риск по "
          : "") +
        x.id +
        " · " +
        money(x.m) +
        " · " +
        x.score +
        "/100. " +
        x.why.join(". ");
      txButton(x);
      if (a) actions.push(["Досье", () => jump(a.id)]);
    }
  } else
    text =
      "Не удалось определить тему. Уточните вопрос о переводах, правилах или работе сайта. Для других тем есть режим «Общий чат» в совместимых браузерах.";
  return { text, actions, next };
}
