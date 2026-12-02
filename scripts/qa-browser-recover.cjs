// Reconnect to our own Node test runner; never export cookies or storage state.
const fs=require('node:fs/promises');
(async()=>{
 const targets=await (await fetch('http://127.0.0.1:9229/json/list')).json();
 const ws=new WebSocket(targets[0].webSocketDebuggerUrl);
 await new Promise(resolve=>ws.addEventListener('open',resolve,{once:true}));
 let next=1;const pending=new Map();
 ws.addEventListener('message',event=>{const msg=JSON.parse(event.data);if(msg.id){const pair=pending.get(msg.id);pending.delete(msg.id);if(msg.error)pair.reject(msg.error);else pair.resolve(msg.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=next++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 try {
 const result=await send('Runtime.evaluate',{expression:"globalThis.__qaPages=[...process.getBuiltinModule('module').createRequire('C:/Users/Fabricio/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/package.json')('playwright').chromium._contexts].flatMap(c=>c.pages());globalThis.__qaPages.map(p=>p.url().split('?')[0])",returnByValue:true});
 if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
 console.log(JSON.stringify(result.result.value));
 const task=process.argv[2];
 if(task){const source=await fs.readFile(task,'utf8');const r=await send('Runtime.evaluate',{expression:source,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);console.log(JSON.stringify(r.result.value));}
 }finally{ws.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
