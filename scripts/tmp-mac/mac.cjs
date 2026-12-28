// temporary: opens "Add panel" in Safari with a mouse's scrollbars and measures it
const fs=require('fs'),http=require('http'),{spawn}=require('child_process')
const D=4460,sleep=ms=>new Promise(r=>setTimeout(r,ms))
const rq=(m,u,b)=>new Promise((ok,no)=>{const d=b?JSON.stringify(b):'';const r=http.request({host:'127.0.0.1',port:D,path:u,method:m,headers:{'content-type':'application/json','content-length':Buffer.byteLength(d)}},s=>{let t='';s.on('data',x=>t+=x);s.on('end',()=>{try{const j=JSON.parse(t);j.value&&j.value.error?no(new Error(j.value.error+' '+j.value.message)):ok(j.value)}catch(e){no(new Error(t.slice(0,300)))}})});r.on('error',no);r.end(d)})
fs.mkdirSync('mac-out',{recursive:true})
;(async()=>{const drv=spawn('safaridriver',['--port',String(D)],{stdio:'inherit'});await sleep(2000);let s;try{
const v=await rq('POST','/session',{capabilities:{alwaysMatch:{browserName:'safari'}}});s='/session/'+v.sessionId;console.log(JSON.stringify(v.capabilities))
await rq('POST',s+'/timeouts',{script:60000,pageLoad:120000});await rq('POST',s+'/window/rect',{x:0,y:0,width:1400,height:900})
const ex=(script,...args)=>rq('POST',s+'/execute/sync',{script,args}),go=url=>rq('POST',s+'/url',{url}),shot=async n=>fs.writeFileSync('mac-out/'+n+'.png',Buffer.from(await rq('GET',s+'/screenshot'),'base64'))
const move=(x,y)=>rq('POST',s+'/actions',{actions:[{type:'pointer',id:'m',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:50,x:Math.round(x),y:Math.round(y)}]}]})
const B='http://localhost:3111'
await go(B+'/tmp-min.html')
for(const x of ['','scrollbar-gutter:stable','overflow-y:scroll'])for(const how of ['at once','later','frame']){
 await ex(`mount(arguments[0]);const p=document.querySelector('.pop'),how=arguments[1];if(how!=='at once'){p.style.maxHeight='min(720px, calc(var(--ah) - 10px))';if(how==='later'){void p.offsetHeight;p.style.setProperty('--ah','420px')}else requestAnimationFrame(()=>requestAnimationFrame(()=>p.style.setProperty('--ah','420px')))}`,x,how)
 await sleep(400);const r=await ex('return read()');console.log('MIN',(x||'as is').padEnd(24),how.padEnd(8),JSON.stringify(r),Math.abs(r.tile3[1]-(r.list[0]+r.client-8))>1?'<<< CUT':'ok')}
await ex('for(const k in arguments[0])localStorage.setItem(k,arguments[0][k])',{__sites:'1','pairlens:section-tours-disabled':'1','pairlens:get-started-dismissed':'1','pairlens:analytics-enabled':'false'})
for(const css of ['','#add-panel-list{scrollbar-gutter:stable!important}','#add-panel-list{overflow-y:scroll!important}']){
await go(B+'/');for(let i=0;i<90;i++){await sleep(1000);if(await ex(`return !!document.querySelector('button[aria-label="Panels"]')`))break}
await sleep(5000);if(css)await ex('const s=document.createElement("style");s.textContent=arguments[0];document.head.append(s)',css)
console.log('APP',css||'as is')
await ex(`window.read=()=>{const l=document.getElementById('add-panel-list');if(!l)return null;const r=l.getBoundingClientRect(),R=e=>e&&+(e.getBoundingClientRect().right-r.left).toFixed(1);const g=[...l.querySelectorAll('.grid button')];return JSON.stringify({w:r.width,h:Math.round(r.height),client:l.clientWidth,scrollW:l.scrollWidth,tile3:R(g[2]),n:g.length,row:R(l.querySelector('[data-panel="web"]')),search:R(l.previousElementSibling),cut:R(g[2])>l.clientWidth-4,cards:l.parentElement.parentElement.children.length})}`)
for(let n=0;n<3;n++){
await ex(`window.log=[];window.go=1;const t0=performance.now();const f=()=>{const r=read();if(r&&r!==log.at(-1)?.[1])log.push([Math.round(performance.now()-t0),r]);if(window.go)requestAnimationFrame(f)};requestAnimationFrame(f);document.querySelector('button[aria-label="Panels"]').click()`)
await sleep(1200);const tag='app'+(css?css.includes('gutter')?'-gutter':'-scroll':'-asis')+n;await shot(tag+'-open')
const at=await ex(`const r=document.querySelectorAll('#add-panel-list .grid button')[2]?.getBoundingClientRect();return r&&[r.left+r.width/2,r.top+30]`)
await ex('log.push(["pointer comes in",""])');if(at){await move(at[0]-3,at[1]);await move(at[0],at[1])}await sleep(500);await shot(tag+'-over')
for(const l of await ex('window.go=0;return log'))console.log(n,...l)
await ex(`document.querySelector('button[aria-label="Panels"]').click()`);await sleep(600);await move(5,300)}}
}catch(e){console.log('FAIL',e.message)}finally{if(s)await rq('DELETE',s).catch(()=>{});drv.kill();process.exit(0)}})()
