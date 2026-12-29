import worker from './server.mjs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const url='https://test.local/';
const load=path=>worker.fetch(new Request(url+path));
const model=vm.runInNewContext((await (await load('topics.js')).text())+';traceTopics');
const post=features=>worker.fetch(new Request(url+'api/intent',{method:'POST',body:JSON.stringify({features}),headers:{'content-type':'application/json'}}));
for(const [q,t] of [['Что такое фишинг?','phishing'],['Сколько подозрительных переводов?','high'],['Как работает ИИ?','learn'],['как загрузить CSV','upload'],['какая погода','unknown'],['расскажи анекдот','unknown'],['что такое дроп','mule']]){
 const r=await post(model.encode(q));assert.equal((await r.json()).topic,t,q)
}
assert.equal((await post([-2])).status,400);
assert.equal((await post(Array(5000).fill(1))).status,413);
console.log(await (await load('api/intent')).json());
assert.equal((await load('picker.js')).status,200);
assert.match(await (await load('index.html')).text(),/id="chatStar"/);
