import fs from "node:fs";import vm from "node:vm";
const traceTopics=vm.runInNewContext(fs.readFileSync("topics.js","utf8")+";traceTopics");
const files=Object.fromEntries(["index.html","theme.css","engine.js","sample.js","cases.js","tools.js","analytics.js","coach.js","desk.js","pdf.js","topics.js","chat.js","picker.js","ui.js"].map(f=>[f,fs.readFileSync(f,"utf8")]));
export default {
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/api/intent") {
      if (req.method === "GET")
        return Response.json({
          model: "trace-ru-tfidf-v1",
          topics: traceTopics.names.length,
        });
      if (req.method !== "POST") return new Response(null, { status: 405 });
      if (!req.headers.get("content-type")?.startsWith("application/json"))
        return new Response(null, { status: 415 });
      const size = Number(req.headers.get("content-length"));
      if (size > 4096) return new Response(null, { status: 413 });
      try {
        const reader=req.body.getReader(),decoder=new TextDecoder();
        let bytes=0,raw="";
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          bytes+=value.byteLength;
          if(bytes>4096){await reader.cancel();return new Response(null,{status:413})}
          raw+=decoder.decode(value,{stream:true});
        }
        const {features}=JSON.parse(raw+decoder.decode());
        return Response.json(
          { topic: traceTopics.predict(features), model: "trace-ru-tfidf-v1" },
          { headers: { "cache-control": "no-store" } },
        );
      } catch {
        return Response.json({ error: "invalid features" }, { status: 400 });
      }
    }
    const key = path === "/" ? "index.html" : path.slice(1);
    if (!Object.hasOwn(files, key))
      return new Response("Not found", { status: 404 });
    return new Response(files[key], {
      headers: {
        "content-type":
          (key.endsWith(".js")
            ? "text/javascript"
            : key.endsWith(".css")
              ? "text/css"
              : "text/html") + "; charset=utf-8",
        "x-content-type-options": "nosniff",
        "cache-control": "no-cache",
      },
    });
  },
};
