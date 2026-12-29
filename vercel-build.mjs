import {mkdirSync,copyFileSync} from 'node:fs';
mkdirSync('dist',{recursive:true});
for(const name of ['index.html','theme.css','engine.js','sample.js','cases.js','tools.js','analytics.js','coach.js','desk.js','pdf.js','topics.js','chat.js','picker.js','ui.js','transactions.csv','results.csv','wallets.csv','review-demo.csv','split.csv','synthetic.csv']){
  copyFileSync(name,'dist/'+name);
}
