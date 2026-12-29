import json,pathlib
def read(f):return pathlib.Path(f).read_text()
pathlib.Path('sample.js').write_text('const sample='+json.dumps(read('transactions.csv'),ensure_ascii=False)+';')
with open("sample.js","a") as f: f.write("const splitExample="+json.dumps(read("split.csv"),ensure_ascii=False)+";")
html=read('index.html').replace('<link rel="stylesheet" href="theme.css">','<style>'+read('theme.css')+'</style>')
for name in ['engine','sample','cases','tools','analytics','coach','desk','pdf','topics','chat','picker','ui']:
 html=html.replace('src="'+name+'.js"></script>', '>'+read(name+'.js')+'</script>')
pathlib.Path('TRACE-Lite.html').write_text(html)
