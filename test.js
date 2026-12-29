const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { analyze, level, results } = require("./engine");
const raw = fs.readFileSync("synthetic.csv", "utf8"),
  d = analyze(raw);
assert.deepEqual([0, 39, 40, 69, 70, 100].map(level), [0, 0, 1, 1, 2, 2]);
assert.equal(d.rows.length, 1000);
assert.equal(d.list.length, 226);
assert.equal(d.rank.filter((x) => x.score >= 70).length, 23);
assert(d.paths.some((p) => p.loop && p.route[0].id === "S000981"));
assert.equal(results(d).trim().split("\n").length, 1001);
for (let o of [...d.list, ...d.rows])
  assert(
    o.score >= 0 && o.score <= 100 && o.why.length > 0 && o.why.length <= 3,
  );
assert.throws(() => analyze("a,b"));
assert.throws(() => analyze(raw.replace("S000002", "S000001")));
assert.throws(() => analyze(raw.replace("2026-11", "2026-13")));
assert.equal(results(analyze(raw.replaceAll(",", ";"))), results(d));
console.log("OK");
const split = fs.readFileSync("split.csv", "utf8");
assert(analyze(split).paths.some((p) => p.split));
assert(!analyze(split.replace("C,D,", "C,E,")).paths.some((p) => p.split));
assert(!analyze(split.replace("14:07", "16:07")).paths.some((p) => p.split));
const competition = analyze(fs.readFileSync("transactions.csv", "utf8"));
assert.equal(results(competition), fs.readFileSync("results.csv", "utf8"));
assert(
  competition.paths.some(
    (p) => p.split && p.arms.length === 3 && p.route.length === 7,
  ),
);
assert(competition.paths.some((p) => p.loop && p.route.length === 4));
assert(
  competition.rows.every(
    (o) =>
      Number.isInteger(o.score) &&
      o.score >= 0 &&
      o.score <= 100 &&
      o.why.length >= 1 &&
      o.why.length <= 3,
  ),
);
console.log("CSV and routes OK");
const cases = require("./cases").investigations(competition);
assert.equal(cases.length, 17);
assert.equal(cases[0].end, 846900);
assert.equal(cases[0].baseline.filter((x) => x >= 70).length, 1);
assert.equal(results(competition), fs.readFileSync("results.csv", "utf8"));
const { groups, matches, metrics } = require("./tools");
const groupsFound = groups(competition);
console.log("Groups", groupsFound.length);
assert.equal(groupsFound.flatMap((g) => g.rows).length, 105);
assert.equal(
  matches(competition, fs.readFileSync("wallets.csv", "utf8")).length,
  2,
);
const fixture = analyze(split);
const unlabelled = metrics(
  fixture,
  "transaction_id,label\nD01,0\nD02,1\nD03,1\nD04,1",
);
assert.equal(unlabelled.FP.length, 1);
assert.equal(unlabelled.TP.length, 3);
assert.throws(() => metrics(competition, "transaction_id,label\nT000001,1"));
const {forest,network,behavior,alternative,intent}=require('./analytics')
const ml=forest(competition.rows)
assert.deepEqual(ml,forest(competition.rows))
assert.equal(ml.size,1000)
const graph=network(competition)
assert(Math.abs(graph.reduce((s,v)=>s+v.pr,0)-1)<1e-8)
const x=competition.rows.find(o=>o.id==='T000803')
const early=analyze(competition.rows.filter(o=>o.t<=x.t))
assert.equal(early.rows.find(o=>o.id===x.id).score,70)
assert.equal(x.score,100)
assert.equal(behavior(competition.accounts.get(x.a),x).n,2)
assert.equal(alternative(competition,x).trial,100)
assert.equal(intent('Куда ушли деньги?'),'money')
assert.equal(results(competition),fs.readFileSync('results.csv','utf8'))
console.log('Analytics OK')
for(const [omit,count] of Object.entries({split:99,cycle:104,pool:81,geo:101})){
 const trial=analyze(competition.rows,omit);
 assert.equal(trial.rank.filter(o=>o.score>=70).length,count);
}
assert.equal(results(competition),fs.readFileSync("results.csv","utf8"));
for(const item of [...competition.rows,...competition.list]){
 assert(Number.isInteger(item.score)&&item.score>=0&&item.score<=100);
 assert(item.why.length>=1&&item.why.length<=3&&item.why.every(s=>s.trim()));
}
const source=fs.readFileSync("transactions.csv","utf8");
assert.equal(results(analyze(source.replaceAll(",","\t"))),results(competition));
const shuffled=source.trim().split("\n");
const header=shuffled.shift();
assert.deepEqual(analyze([header,...shuffled.reverse()].join("\n")).rank.map(o=>[o.id,o.score]),competition.rank.map(o=>[o.id,o.score]));
console.log("Controls, ranking and explanations OK");
const { createCoach } = require('./coach');
const learner = createCoach(competition);
assert.equal(learner.predict('T000806'), null);
learner.restore(fs.readFileSync('review-demo.csv', 'utf8'));
assert.equal(learner.predict('T000804'), null);
assert.equal(Math.round(learner.predict('T000806').share * 100), 95);
assert(!learner.nearest('T000806').some(o=>o.x.id==='T000806'));
const copy = createCoach(competition);
copy.restore(learner.exportCSV());
assert.deepEqual(copy.labels,learner.labels);
assert.throws(()=>copy.restore('transaction_id,review\nT000804,0\nT000805,2'));
assert.deepEqual(copy.labels,learner.labels);
copy.teach('T000804',null);
assert.equal(copy.predict('T000806'),null);
assert.equal(results(competition),fs.readFileSync('results.csv','utf8'));
console.log('Review training and CSV round trip OK');
