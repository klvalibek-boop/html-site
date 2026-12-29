const fs = require("node:fs");
const { analyze, results } = require("./engine");
const data = analyze(fs.readFileSync("transactions.csv", "utf8"));
if (data.rows.length !== 1000) throw Error("Для сдачи требуется 1000 операций");
fs.writeFileSync("results.csv", results(data));
console.log(
  "Операций:",
  data.rows.length,
  "Высокий риск:",
  data.rank.filter((x) => x.score >= 70).length,
  "Цепочек:",
  data.paths.length,
);
