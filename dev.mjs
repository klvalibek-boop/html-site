import http from "node:http";
import worker from "./server.mjs";
const arg = process.argv.indexOf("--port");
const port = Number(
  arg >= 0 ? process.argv[arg + 1] : process.env.PORT || 4173,
);
http
  .createServer(async (req, res) => {
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 4096) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const r = await worker.fetch(
        new Request("http://localhost" + req.url, {
          method: req.method,
          headers: req.headers,
          body: bytes ? Buffer.concat(chunks) : undefined,
        }),
      );
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch {
      res.writeHead(400).end();
    }
  })
  .listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
