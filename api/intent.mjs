import model from "../topics.js";
const traceTopics = model;
export default {
  async fetch(req) {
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
};
