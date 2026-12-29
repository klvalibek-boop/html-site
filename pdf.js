// One A4 page, embedded JPEG for Cyrillic text without remote fonts.
function pdfBytes(image, w, h) {
  const enc = new TextEncoder(),
    parts = [],
    offsets = [0];
  let pos = 0;
  function push(v) {
    const data = typeof v === "string" ? enc.encode(v) : v;
    pos += data.length;
    parts.push(data);
  }
  function obj(n, s) {
    offsets.push(pos);
    push(n + " 0 obj\n" + s + "\nendobj\n");
  }
  push("%PDF-1.4\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(
    3,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im 4 0 R >> >> /Contents 5 0 R >>",
  );
  offsets.push(pos);
  push(
    "4 0 obj\n<< /Type /XObject /Subtype /Image /Width " +
      w +
      " /Height " +
      h +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
      image.length +
      " >>\nstream\n",
  );
  push(image);
  push("\nendstream\nendobj\n");
  const paint = "q 595 0 0 842 0 0 cm /Im Do Q\n";
  obj(5, "<< /Length " + paint.length + " >>\nstream\n" + paint + "endstream");
  const xref = pos;
  push("xref\n0 6\n0000000000 65535 f \n");
  for (const off of offsets.slice(1))
    push(String(off).padStart(10, "0") + " 00000 n \n");
  push("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(parts, { type: "application/pdf" });
}
function makePDF(id) {
  const a = d.accounts.get(id),
    x = a.all[0],
    cf = alternative(d, x);
  const c = document.createElement("canvas");
  c.width = 1530;
  c.height = 2166;
  const ctx = c.getContext("2d");
  ctx.scale(1.5, 1.5);
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function line(
    t,
    x,
    y,
    size = 20,
    color = "#152844",
    width = 912,
    bold = false,
  ) {
    ctx.fillStyle = color;
    ctx.font = (bold ? "bold " : "") + size + "px Arial, sans-serif";
    ctx.fillText(t, x, y, width);
  }
  rect(0, 0, 1020, 1444, "#ffffff");
  rect(0, 0, 1020, 160, "#11243a");
  line(
    "aurateam     /     TRACE Lite      ·      Проверка счёта",
    50,
    51,
    22,
    "#8af2d6",
  );
  line(id, 50, 120, 44, "white", 530, true);
  line(
    a.score + " / 100   ·   " + labels[level(a.score)],
    630,
    110,
    27,
    "white",
    340,
    true,
  );
  line(
    "Справка " +
      id +
      "–" +
      x.id +
      "   ·   " +
      new Date().toLocaleDateString("ru-RU"),
    50,
    200,
  );
  line(
    "Входящие   " +
      money(total(a.in)) +
      "      /      Исходящие   " +
      money(total(a.out)) +
      "      /      Операций   " +
      a.all.length,
    50,
    240,
    22,
  );
  line("Основания оценки   ·   " + x.id, 50, 299, 25, "#116b63", 900, true);
  x.why.forEach((w, i) => line("• " + w, 50, 338 + 32 * i, 19));
  line(
    "Прямые связи   ·   до шести контрагентов по риску операций",
    50,
    468,
    22,
    "#116b63",
    910,
    true,
  );
  rect(50, 488, 920, 310, "#102339");
  const picks = [...new Set(a.all.map((o) => (o.a === id ? o.b : o.a)))]
    .filter((k) => k !== id)
    .slice(0, 6);
  function node(u, v, k) {
    const n = d.accounts.get(k).score;
    ctx.fillStyle = ["#8be6d4", "#ffd27c", "#ff998d"][level(n)];
    ctx.beginPath();
    ctx.arc(u, v, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "center";
    line(n, u, v + 6, 17, "#122137", 40, true);
    line(k, u, v + 45, 17, "white", 156);
    ctx.textAlign = "left";
  }
  picks.forEach((k, i) => {
    const px = i % 2 === 0 ? 175 : 845,
      py = 542 + Math.floor(i / 2) * 100;
    let o = a.all.find((r) => r.a === k || r.b === k),
      out = o.a === id;
    let u = out ? 510 : px,
      v = out ? 633 : py,
      dx = (out ? px : 510) - u,
      dy = (out ? py : 633) - v;
    const angle = Math.atan2(dy, dx),
      len = Math.hypot(dx, dy) - 26;
    ctx.save();
    ctx.translate(u, v);
    ctx.rotate(angle);
    rect(23, -1, len - 23, 2, "#94b7d6");
    ctx.beginPath();
    ctx.moveTo(len, 0);
    ctx.lineTo(len - 12, -6);
    ctx.lineTo(len - 12, 6);
    ctx.fill();
    ctx.restore();
    line(o.id, (px + 510) / 2 - 40, (py + 633) / 2 - 10, 14, "#e3effb", 90);
    node(px, py, k);
  });
  node(510, 633, id);
  line(
    "Хронология   ·   до шести операций с наибольшим риском",
    50,
    848,
    22,
    "#116b63",
    905,
    true,
  );
  a.all
    .slice(0, 6)
    .sort((a, b) => a.t - b.t)
    .forEach((o, i) => {
      let y = 891 + 39 * i;
      if (!(i % 2)) rect(50, y - 26, 920, 39, "#eef3f7");
      line(o.date, 60, y, 17, "#16304a", 180);
      line(o.id, 258, y, 17, "#16304a", 100);
      line(o.a + " → " + o.b, 382, y, 17, "#16304a", 252);
      line(money(o.m), 650, y, 17, "#16304a", 178);
      line(o.score + "/100", 854, y, 17, "#16304a", 92, true);
    });
  line("Что проверить перед выводом", 50, 1164, 24, "#116b63", 900, true);
  line(cf.points[0], 50, 1210, 19);
  line(
    cf.cautions[0] ||
      "Сверьте время, назначение платежа и документы по операции " + x.id + ".",
    50,
    1248,
    19,
  );
  line(
    "Проверьте повторные операции с теми же контрагентами и возможные возвраты.",
    50,
    1287,
    19,
  );
  rect(50, 1330, 920, 70, "#daf6ef");
  line(
    "Оценка задаёт порядок проверки. Решение принимает аналитик.",
    68,
    1373,
    21,
    "#12453f",
    880,
    true,
  );
  const img = Uint8Array.from(
    atob(c.toDataURL("image/jpeg", 0.94).split(",")[1]),
    (v) => v.charCodeAt(0),
  );
  save(
    "TRACE-" + id + ".pdf",
    pdfBytes(img, c.width, c.height),
    "application/pdf",
  );
}
