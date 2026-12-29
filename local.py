"""Optional loopback-only assistant. No external services."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import json, urllib.request, os
class Handler(SimpleHTTPRequestHandler):
    def allowed(self):
        return self.headers.get("Host") in ("localhost:8787","127.0.0.1:8787")
    def do_GET(self):
        if not self.allowed():return self.send_error(403)
        super().do_GET()
    def do_POST(self):
        if not self.allowed() or self.headers.get("Origin")!="http://"+self.headers["Host"] or self.path!="/brief":return self.send_error(403)
        try:
            size=int(self.headers['Content-Length'])
            if not 0<size<=4096:raise ValueError()
            x=json.loads(self.rfile.read(size))
            rules=set("amount night age limit burst many via route geo batch pool novel".split())
            ops=[dict(score=int(y['score']),direction='in' if y['direction']=='in' else 'out',flags=sorted(set(y['flags'])&rules)) for y in x['ops'][:3]]
            facts=dict(neighbors=int(x['neighbors']),routes=int(x['routes']),ops={'TX'+str(i+1):v for i,v in enumerate(ops)})
            prompt='На русском дай аналитику три коротких предложения. Сошлись на TX1. Используй лишь эти признаки. Не обвиняй. route означает маршрут, pool сбор и вывод, novel новый получатель, via транзит, burst серия. Предложи проверку. '+json.dumps(facts)
            body=dict(model=os.getenv('TRACE_MODEL','qwen2.5:3b'),prompt=prompt,stream=False,options={'temperature':0.1,'num_predict':240})
            req=urllib.request.Request('http://127.0.0.1:11434/api/generate',json.dumps(body).encode(),{'Content-Type':'application/json'})
            with urllib.request.urlopen(req,timeout=90) as r:answer=json.load(r)['response']
            data=json.dumps({'text':answer}).encode()
        except Exception:return self.send_error(503)
        self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(data)
if __name__=='__main__':ThreadingHTTPServer(('127.0.0.1',8787),Handler).serve_forever()
