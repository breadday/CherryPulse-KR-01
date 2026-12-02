// Local-only interactive browser verification. All API responses below are fixtures.
// localhost is a trustworthy origin for Secure-cookie/Web Locks tests in Chromium.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../web');
let sequence=0,hold=false,release=null,requests=[];
const harness=String.raw`<!doctype html><meta charset="utf-8"><title>CherryPulse 로컬 쿠키 검사</title>
<style>body{font:16px sans-serif;max-width:1000px;margin:30px auto}button{padding:12px}pre{white-space:pre-wrap}iframe{width:440px;height:320px}</style>
<h1>CherryPulse 로컬 쿠키 검사</h1><p>인증·예약은 localhost의 대역 응답만 사용합니다. 실제 계좌·증권사·운영 서버에 연결하지 않습니다.</p>
<button id="start">검사 시작</button><pre id="result">대기 중</pre><div id="frames"></div>
<script>
const result=document.querySelector('#result');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const control=async action=>(await fetch('/__control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})})).json();
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
async function until(fn,message){for(let i=0;i<200;i++){if(await fn())return;await pause(25);}throw Error('timeout: '+message);}
async function create(){const f=document.createElement('iframe');f.src='/#orders';document.querySelector('#frames').append(f);await new Promise(r=>f.onload=r);await until(()=>f.contentWindow.CherryAuth,'app');return {frame:f,w:f.contentWindow,d:f.contentDocument};}
const locked=a=>a.d.querySelector('#reservation-tools').hidden && !a.d.querySelector('#reservation-list').children.length;
function login(a){const form=a.d.querySelector('#reservation-login');a.d.querySelector('#reservation-pin').value='123456';return form.onsubmit({preventDefault(){},currentTarget:form});}
const logout=a=>a.d.querySelector('#reservation-logout').onclick();
const lock=a=>a.w.dispatchEvent(new a.w.Event('unified-locked'));
const cookies=async()=>(await fetch('/__cookies')).json();
async function waitHeld(){await until(async()=>!!(await control('status')).held,'held request');}
async function clean(){await control('release');for(const f of document.querySelectorAll('#frames iframe'))f.remove();await control('reset');}
document.querySelector('#start').onclick=async()=>{
const button=document.querySelector('#start');button.disabled=true;const checks=[];result.textContent='실행 중…';
async function check(name,fn){await clean();await fn();checks.push(name);result.textContent=JSON.stringify({running:true,passed:checks.length,checks},null,2);}
try{
await check('늦은 로그인 이후 로그아웃: 쿠키 삭제와 화면 잠금',async()=>{
 const a=await create();await control('hold');const old=login(a);await waitHeld();const out=logout(a);ensure(locked(a),'logout must lock immediately');
 const before=(await control('status')).requests.filter(r=>r.action==='logout').length;await pause(80);
 ensure((await control('status')).requests.filter(r=>r.action==='logout').length===before,'logout overtook old response');await control('release');await Promise.all([old,out]);
 ensure(!(await cookies()).reservation,'old login cookie survived logout');ensure(locked(a),'locked UI restored');
});
await check('늦은 로그인 이후 새 로그인: 최신 쿠키 유지',async()=>{
 const a=await create();await control('hold');const old=login(a);await waitHeld();const before=(await control('status')).logins;lock(a);const fresh=login(a);await pause(80);
 ensure((await control('status')).logins===before,'fresh request overtook old');await control('release');await Promise.all([old,fresh]);
 ensure((await cookies()).reservation==='fixture-'+(before+1),'new cookie lost');ensure(!locked(a),'fresh login failed');
});
await check('오래된 device-unlocked와 pageshow는 잠금 해제 불가',async()=>{
 const a=await create();lock(a);await pause(100);const before=(await control('status')).requests.length;
 a.w.dispatchEvent(new a.w.CustomEvent('device-unlocked',{detail:'stale'}));a.w.dispatchEvent(new a.w.Event('pageshow'));await pause(100);
 ensure(locked(a),'stale event restored UI');ensure((await control('status')).requests.length===before,'stale event started request');
});
await check('계좌 PIN 응답과 로그아웃: 공유 쿠키 순서',async()=>{
 const a=await create();await control('hold');const form=a.d.querySelector('#global-pin-form');a.d.querySelector('#global-pin').value='123456';
 const old=form.onsubmit({preventDefault(){},currentTarget:form});await waitHeld();const out=logout(a);await control('release');await Promise.all([old,out]);
 ensure(!(await cookies()).reservation,'account login cookie survived logout');ensure(locked(a),'account event unlocked reservations');
});
await check('보드 iframe 인증은 부모와 동일한 쿠키 큐 사용',async()=>{
 const a=await create();const child=a.d.querySelector('#watchlist iframe');child.loading='eager';await until(()=>child.contentWindow.CherryPulseCloud,'board iframe');
 const w=child.contentWindow;ensure(w.CherryAuth===a.w.CherryAuth,'coordinator is not shared');await control('hold');
 const client=w.CherryPulseCloud.createClient(w.fetch.bind(w),()=>w.crypto.randomUUID(),w.CherryPulseBoardBackup,true);
 const old=client.auth('123456').catch(e=>e.code);await waitHeld();const out=logout(a);await control('release');ensure(await old==='STALE_AUTH','old iframe auth accepted');await out;
 ensure(!(await cookies()).reservation,'iframe cookie survived logout');ensure(locked(a),'iframe restored UI');
});
await check('별도 문서의 Web Lock: 이전 로그인·로그아웃·새 로그인 순서',async()=>{
 const a=await create(),b=await create();ensure(a.w.CherryAuth!==b.w.CherryAuth,'expected independent coordinators');
 await control('hold');const old=login(a);await waitHeld();const before=(await control('status')).logins;
 const out=logout(a);const fresh=login(b);await pause(80);ensure((await control('status')).logins===before,'fresh auth overtook in-flight login');
 await control('release');await Promise.all([old,out,fresh]);ensure((await cookies()).reservation==='fixture-'+(before+1),'old logout cleared new cookie');
 ensure(!locked(b),'new document session not restored');
});
result.textContent=JSON.stringify({status:'PASSED',passed:checks.length,checks,actualSecureHttpOnlyCookie:true,webLocks:!!navigator.locks,origin:location.origin,brokerCalls:false},null,2);
}catch(e){result.textContent=JSON.stringify({status:'FAILED',passed:checks.length,checks,error:String(e.stack||e)},null,2);}
finally{await clean();button.disabled=false;}
};
</script>`;
const server=http.createServer(async(req,res)=>{
 let raw='';for await(const c of req)raw+=c;const body=raw?JSON.parse(raw):{};
 const url=new URL(req.url,'http://localhost');
 const send=(value,status=200,cookie)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})});res.end(JSON.stringify(value));};
 if(url.pathname==='/__control'){
  if(body.action==='hold')hold=true;
  if(body.action==='release'){release?.();release=null;}
  if(body.action==='reset'){hold=false;requests=[];return send({ok:true},200,'__Host-cp-reservations=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');}
  return send({held:!!release,logins:sequence,requests});
 }
 if(url.pathname==='/__cookies'){const match=(req.headers.cookie||'').match(/(?:^|; )__Host-cp-reservations=([^;]+)/);return send({reservation:match?.[1]||null});}
 if(url.pathname==='/__test'){res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-src 'self'"});return res.end(harness);}
 if(url.pathname.startsWith('/api/')){
  requests.push({path:url.pathname,method:req.method,action:body.action});
  if(url.pathname==='/api/device-pin'){
   const n=++sequence;if(hold){hold=false;await new Promise(r=>{release=r;});}
   return send({ticket:'fixture-ticket'},200,'__Host-cp-reservations=fixture-'+n+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=900');
  }
  if(body.action==='logout')return send({ok:true},200,'__Host-cp-reservations=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
  if(url.pathname==='/api/account')return send({},401);
  if(url.pathname==='/api/reservations')return send(url.searchParams.get('view')==='board'?{revision:0,snapshot:null}:{rows:[],scheduledPaperAvailable:true});
  return send({},404);
 }
 const file=path.resolve(root,url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1)));
 if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 let content;
 try{content=fs.readFileSync(file);}
 catch{res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':file.endsWith('.js')?'application/javascript':file.endsWith('.json')?'application/json':file.endsWith('.css')?'text/css':'text/html','Content-Security-Policy':"connect-src 'self'; frame-src 'self'"});res.end(content);
});
server.listen(8765,'127.0.0.1',()=>console.log('Local fixture browser checks: http://localhost:8765/__test'));
