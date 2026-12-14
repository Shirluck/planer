const fs=require('fs'), path=require('path');
const args=process.argv.slice(2),dir=process.env.FAKE_CC_DIR;
if(args[0]==='login'){
  if(args[1]!=='status'&&dir)fs.writeFileSync(path.join(dir,'logged-in'),'1');
  console.log(!dir||fs.existsSync(path.join(dir,'logged-in'))?'Logged in using ChatGPT':'Not logged in');
  process.exit(0);
}
const prompt=fs.readFileSync(0,'utf8');
if(!dir)process.exit(1);
const log=path.join(dir,'log.jsonl');
const i=fs.existsSync(log)?fs.readFileSync(log,'utf8').split('\n').filter(Boolean).length:0;
const images=args.flatMap((v,k)=>v==='--image'?[fs.statSync(args[k+1]).size]:[]);
fs.appendFileSync(log,JSON.stringify({args,images,system:prompt,content:[{type:'text',text:prompt}],cwd:process.cwd()})+'\n');
const result=JSON.parse(fs.readFileSync(path.join(dir,'script.json'),'utf8'))[i];
for(const call of result.tool_calls||[])call.input=JSON.stringify(call.input);
setTimeout(()=>fs.writeFileSync(args[args.indexOf('-o')+1],JSON.stringify(result)),result.delayMs||0);
