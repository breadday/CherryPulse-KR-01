const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const source=readFileSync(require.resolve('../reservation-client.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred() {let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function fixture({fetcher, browser=false, locks, storage, parent}={}) {
  const handlers=new Map(), elements=new Map(), calls=[], states=[];
  const event=(type,detail)=>({type,detail});
  const node=()=>({children:[],dataset:{},textContent:'',value:'',disabled:false,hidden:false,
    parentElement:{},addEventListener(){},requestSubmit(){},showModal(){},close(){},reset(){},
    append(...children){this.children.push(...children);},replaceChildren(){this.children=[];this.textContent='';},
    querySelector(){return this.button ||= node();},focus(){},select(){}});
  const el=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id);};
  const window={parent,setInterval(){},confirm:()=>true,prompt:()=>null,
    addEventListener(type,cb){if(!handlers.has(type))handlers.set(type,[]);handlers.get(type).push(cb);},
    dispatchEvent(e){for(const cb of handlers.get(e.type)||[])cb(e);}};
  const context={window,document:{getElementById:el,createElement:node,addEventListener(){},querySelectorAll:()=>[],querySelector:selector=>selector==='#watchlist iframe'?null:el(selector.slice(1))},
    Event:class {constructor(type){this.type=type;}},CustomEvent:class {constructor(type,options={}){Object.assign(this,event(type,options.detail));}},
    AbortSignal,location:{hash:'#orders',origin:'https://fixture.test'},console,setTimeout:()=>0,clearTimeout(){},requestAnimationFrame:fn=>fn(),addEventListener:window.addEventListener.bind(window),
    fetch:async(url,options)=>{
      const call={url,method:options.method,body:options.body?JSON.parse(options.body):undefined,options};
      calls.push(call);
      return fetcher?fetcher(call):reply({rows:[],scheduledPaperAvailable:true});
    }};
  if(browser)context.navigator={locks};
  if(storage)context.localStorage=storage;
  const api=vm.runInNewContext(source+';CherryReservations.attach({edit(){},sessionChanged:active=>states.push(active)});',Object.assign(context,{states}));
  el('reservation-pin').value='012345';
  return {api,el,calls,states,window,context,auth:window.CherryAuth,
    emit:(type,detail)=>window.dispatchEvent(event(type,detail)),
    login:()=>el('reservation-login').onsubmit({preventDefault(){},currentTarget:el('reservation-login')}),
    refresh:()=>el('reservation-refresh').onclick(),logout:()=>el('reservation-logout').onclick()};
}
const reply=(body={},status=200)=>({ok:status>=200 && status<300,status,json:async()=>body});
const details={code:'005930',name:'삼성전자',qty:1,price:1000,type:'지정가',side:'매수',date:'2026-12-01',time:'09:05'};
const scheduled={id:'id',version:2,status:'scheduled',details};
function assertLocked(f) {assert.equal(f.api.signedIn(),false);assert.equal(f.api.canSchedulePaper(),false);assert.equal(f.el('reservation-list').children.length,0);}
test('late login success after lock cannot restore session or start GET',async()=>{
  const late=deferred(), f=fixture({fetcher:()=>late.promise});
  const login=f.login(); await tick(); f.emit('unified-locked'); const status=f.el('reservation-status').textContent;
  late.resolve(reply({ticket:'old'})); await login;
  assertLocked(f); assert.deepEqual(f.calls.map(c=>c.method),['POST']);
  assert.equal(f.el('reservation-status').textContent,status);
});
test('late login failure cannot overwrite a newer successful login or release its button',async()=>{
  const old=deferred(), next=deferred();let posts=0;
  const f=fixture({fetcher:c=>c.url==='/api/device-pin'?(++posts===1?old.promise:next.promise):reply({rows:[]})});
  const first=f.login();await tick(); f.emit('unified-locked'); const second=f.login();
  old.resolve(reply({},401)); await first; await tick();
  assert.equal(f.el('reservation-login').querySelector().disabled,true);
  next.resolve(reply({ticket:'new'}));await second;
  assert.equal(f.api.signedIn(),true);assert.equal(f.el('reservation-pin').value,'');
});
test('late list response after PIN rotation cannot restore reservations or capability',async()=>{
  const late=deferred(),f=fixture({fetcher:()=>late.promise});const query=f.refresh();
  f.emit('pin-rotated');late.resolve(reply({rows:[scheduled],scheduledPaperAvailable:true}));await query;
  assertLocked(f);assert.match(f.el('reservation-status').textContent,/새 PIN/);
});
for(const status of [200,409,503])test(`late save ${status} after lock cannot start follow-up request or change status`,async()=>{
  const late=deferred(), f=fixture({fetcher:c=>c.method==='GET'?reply({rows:[]}):late.promise});
  await f.refresh();const saving=f.api.save('id',null,details);f.emit('unified-locked');const text=f.el('reservation-status').textContent;
  late.resolve(reply({},status));assert.equal(await saving,false);assertLocked(f);
  assert.deepEqual(f.calls.map(c=>c.method),['GET','POST']);assert.equal(f.el('reservation-status').textContent,text);
});
test('late GET failure cannot invalidate a fresh login session',async()=>{
  const late=deferred();let gets=0;
  const f=fixture({fetcher:c=>c.method==='GET'?(++gets===1?late.promise:reply({rows:[]})):reply({ticket:'new'})});
  const query=f.refresh();f.emit('unified-locked');await f.login();late.resolve(reply({},401));await query;
  assert.equal(f.api.signedIn(),true);assert.match(f.el('reservation-status').textContent,/예약 0건/);
});
test('logout locks immediately while login is pending; cookie clearing waits for old cookie write',async()=>{
  const old=deferred(), writes=[];
  const f=fixture({fetcher:async c=>{
    if(c.url==='/api/device-pin'){await old.promise;writes.push('old-login-cookie');return reply({ticket:'old'});}
    writes.push('clear-cookie');return reply({});
  }});
  const login=f.login();await tick();const logout=f.logout();assertLocked(f);await tick();
  assert.equal(f.calls.length,1);old.resolve();await Promise.all([login,logout]);
  assert.deepEqual(writes,['old-login-cookie','clear-cookie']);assertLocked(f);
  assert.deepEqual(f.calls.map(c=>c.method),['POST','POST']);
  assert.equal(f.calls[0].options.signal,undefined);
});
test('old cookie write completes before fresh login begins; only new session can refresh',async()=>{
  const old=deferred(), cookies=[];let posts=0;
  const f=fixture({fetcher:async c=>{
    if(c.method==='GET')return reply({rows:[]});
    const n=++posts;if(n===1)await old.promise;cookies.push(n);return reply({ticket:String(n)});
  }});
  const first=f.login();await tick();f.emit('unified-locked');const second=f.login();await tick();
  assert.equal(posts,1);old.resolve();await Promise.all([first,second]);
  assert.deepEqual(cookies,[1,2]);assert.equal(f.api.signedIn(),true);
  assert.deepEqual(f.calls.map(c=>c.method),['POST','POST','GET']);
});
test('remote logout failure reports unconfirmed remote state and next login works',async()=>{
  const f=fixture({fetcher:c=>c.body?.action==='logout'?Promise.reject(Error('offline')):reply({rows:[],ticket:'new'})});
  await f.refresh();await f.logout();assertLocked(f);assert.match(f.el('reservation-status').textContent,/서버 로그아웃은 확인하지 못/);
  await f.login();assert.equal(f.api.signedIn(),true);
});
test('unscoped and replayed device-unlocked events cannot unlock or start GET',async()=>{
  const f=fixture();f.emit('unified-locked');const before=f.calls.length;
  f.emit('device-unlocked','old-ticket');f.emit('pageshow');await f.refresh();await tick();
  assertLocked(f);assert.equal(f.calls.length,before);
  const token=f.auth.token();let issued;
  f.window.addEventListener('device-unlocked',e=>{issued=e;});
  f.auth.publish('current',token);await tick();assert.equal(f.api.signedIn(),true);
  f.emit('pin-rotated');const count=f.calls.length;f.window.dispatchEvent(issued);await tick();
  assertLocked(f);assert.equal(f.calls.length,count);
});
test('late paper preview after lock cannot ask for confirmation or submit',async()=>{
  const late=deferred();let confirmations=0;
  const kst=new Date(Date.now()+9*3600000).toISOString();
  const paperRow={...scheduled,status:'due',details:{...details,date:kst.slice(0,10),time:kst.slice(11,16)}};
  const f=fixture({fetcher:c=>c.method==='GET'?reply({rows:[paperRow]}):late.promise});
  f.window.confirm=()=>{confirmations++;return true;};await f.refresh();
  const card=f.el('reservation-list').children[0], button=card.children.at(-1);
  const checking=button.onclick();f.emit('unified-locked');late.resolve(reply({confirmation:'old-confirmation'}));await checking;
  assertLocked(f);assert.equal(confirmations,0);assert.equal(f.calls.length,2);
});
test('duplicate save submits once and obsolete detached edit/cancel controls stay inert',async()=>{
  const late=deferred(),f=fixture({fetcher:c=>c.method==='GET'?reply({rows:[scheduled]}):late.promise});
  await f.refresh();const card=f.el('reservation-list').children[0];
  const first=f.api.save('id',null,details);assert.equal(await f.api.save('id',null,details),false);
  f.emit('unified-locked');card.children.at(-3).onclick();card.children.at(-1).onclick();
  late.resolve(reply({}));await first;assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});
test('coordinator serializes distinct browser contexts under the same Web Lock',async()=>{
  let serial=Promise.resolve(), active=0,max=0;
  const locks={request(name,fn){assert.equal(name,'cherryplus-auth-cookie');const task=serial.then(async()=>{active++;max=Math.max(max,active);try{return await fn();}finally{active--;}});serial=task.catch(()=>{});return task;}};
  const data=new Map(),storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  const first=fixture({browser:true,locks,storage}),second=fixture({browser:true,locks,storage});
  const late=deferred(), sequence=[],token=first.auth.token();
  const a=first.auth.run(token,async()=>{sequence.push('first');await late.promise;sequence.push('first-complete');});
  const b=second.auth.run(token,async()=>sequence.push('second'));
  await tick();assert.deepEqual(sequence,['first']);late.resolve();await Promise.all([a,b]);
  assert.deepEqual(sequence,['first','first-complete','second']);assert.equal(max,1);
});
test('missing browser lock support blocks authentication before network',async()=>{
  const f=fixture({browser:true,storage:{getItem:()=>null,setItem(){}}});await f.login();assertLocked(f);assert.equal(f.calls.length,0);
});
test('embedded board shares the parent coordinator and rejected queued auth makes no request',async()=>{
  const f=fixture(),child=fixture({parent:f.window});assert.equal(child.auth,f.auth);
  const gate=deferred(),token=f.auth.token();const first=f.auth.run(token,()=>gate.promise);
  let called=false;const queued=f.auth.run(token,()=>{called=true;});const rejected=assert.rejects(queued,/STALE_AUTH/);
  await tick();f.emit('unified-locked');gate.resolve();await first;await rejected;assert.equal(called,false);
});

function attachAccount(f) {
  f.el('device-mode').value='unlock';
  vm.runInNewContext(readFileSync(require.resolve('../account-device-view.js'),'utf8'),f.context);
  vm.runInNewContext(readFileSync(require.resolve('../account-view.js'),'utf8'),f.context);
}
test('actual global PIN sender cannot publish stale unlock after account lock',async()=>{
  const late=deferred(),f=fixture({fetcher:c=>c.url==='/api/device-pin'?late.promise:reply({},401)});
  attachAccount(f);await tick();
  const form=f.el('global-pin-form');f.el('global-pin').value='123456';
  const login=form.onsubmit({preventDefault(){},currentTarget:form});await tick();
  const logout=f.el('account-lock').onclick();assertLocked(f);
  late.resolve(reply({ticket:'old'}));await Promise.all([login,logout]);
  assertLocked(f);assert.equal(f.calls.filter(c=>c.url==='/api/reservations' && c.method==='GET').length,0);
  assert.equal(form.querySelector().disabled,false);
});
test('actual account PIN and reservation PIN share one cookie queue and only latest can unlock',async()=>{
  const late=deferred();let logins=0;
  const f=fixture({fetcher:c=>c.url==='/api/device-pin'?(++logins===1?late.promise:reply({ticket:'fresh'})):c.url==='/api/account'?reply({},401):reply({rows:[]})});
  attachAccount(f);await tick();
  const form=f.el('device-form');f.el('device-pin').value='123456';
  const old=form.onsubmit({preventDefault(){},currentTarget:form});await tick();
  f.emit('unified-locked');const next=f.login();await tick();assert.equal(logins,1);
  late.resolve(reply({ticket:'old'}));await Promise.all([old,next]);assert.equal(logins,2);
  assert.equal(f.api.signedIn(),true);assert.equal(form.querySelector().disabled,false);
});
test('actual unified cloud client rejects old auth and refuses resume after lock',async()=>{
  const late=deferred(),f=fixture({fetcher:c=>c.url==='/api/device-pin'?late.promise:reply({revision:0,snapshot:null})});
  vm.runInNewContext(readFileSync(require.resolve('./cloud-client.js'),'utf8'),f.context);
  const client=f.context.CherryPulseCloud.createClient(f.context.fetch,()=> 'id',{},true);
  const login=client.auth('123456');await tick();f.emit('unified-locked');late.resolve(reply({ticket:'old'}));
  await assert.rejects(login,/STALE_AUTH/);const before=f.calls.length;
  await assert.rejects(client.resume(),/UNAUTHENTICATED/);assert.equal(f.calls.length,before);assert.equal(client.signedIn(),false);
});
test('actual PIN recovery waits for old login cookie and prevents late UI restoration',async()=>{
  const late=deferred(),f=fixture({fetcher:c=>c.url==='/api/device-pin'?late.promise:reply({configured:true})});
  vm.runInNewContext(readFileSync(require.resolve('../pin-settings.js'),'utf8'),f.context);
  const login=f.login();await tick();
  f.el('new-pin').value=f.el('repeat-pin').value='123456';f.el('owner-code').value='a'.repeat(64);
  const form=f.el('pin-recovery'),recovery=form.onsubmit({preventDefault(){},currentTarget:form});await tick();
  assert.equal(f.calls.length,1);late.resolve(reply({ticket:'old'}));await Promise.all([login,recovery]);
  assert.deepEqual(f.calls.map(c=>c.body.action),['unlock','recover-pin']);assertLocked(f);
  assert.match(f.el('reservation-status').textContent,/새 PIN/);
});

test('storage write refusal prevents auth instead of reusing an old session token',async()=>{
  const locks={request:(name,fn)=>fn()},storage={getItem:()=>null,setItem(){throw Error('denied');}};
  const f=fixture({browser:true,locks,storage});await f.login();assertLocked(f);assert.equal(f.calls.length,0);
});
test('late bootstrap account response cannot restore account data after lock',async()=>{
  const late=deferred(),f=fixture({fetcher:c=>c.url==='/api/account'?late.promise:reply({rows:[]})});
  attachAccount(f);f.emit('unified-locked');
  late.resolve(reply({holdings:[],fetchedAt:'2026-12-01T00:00:00Z'}));await tick();
  assert.equal(f.el('viewer-key').required,true);assertLocked(f);
});

test('cross-tab fresh login cannot overtake an already requested logout',async()=>{
  let serial=Promise.resolve();
  const locks={request(name,fn){const task=serial.then(fn);serial=task.catch(()=>{});return task;}};
  const data=new Map(),storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  const a=fixture({browser:true,locks,storage}),b=fixture({browser:true,locks,storage});
  const gate=deferred(),sequence=[],token=a.auth.token();
  const old=a.auth.run(token,async()=>{sequence.push('old-login');await gate.promise;});
  await tick();
  const logout=a.auth.run(token,async()=>sequence.push('logout'),true);
  const fresh=b.auth.run(token,async()=>sequence.push('fresh-login'));
  gate.resolve();await Promise.all([old,logout,fresh]);
  assert.deepEqual(sequence,['old-login','logout','fresh-login']);
});

test('delayed obsolete storage notification does not invalidate a newer login',async()=>{
  let serial=Promise.resolve();const locks={request(name,fn){const task=serial.then(fn);serial=task.catch(()=>{});return task;}};
  const data=new Map(),storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  const late=deferred(),f=fixture({browser:true,locks,storage,fetcher:c=>c.url==='/api/device-pin'?late.promise:reply({rows:[]})});
  const login=f.login();await tick();
  f.window.dispatchEvent({type:'storage',key:'cherryplus.auth.version',newValue:'obsolete'});
  late.resolve(reply({ticket:'fresh'}));await login;
  assert.equal(f.api.signedIn(),true);assert.deepEqual(f.calls.map(c=>c.method),['POST','GET']);
});
test('current external storage version invalidates the session and replaying it is inert',async()=>{
  const locks={request:(name,fn)=>fn()},data=new Map(),storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
  const f=fixture({browser:true,locks,storage});await f.login();assert.equal(f.api.signedIn(),true);
  storage.setItem('cherryplus.auth.version','external-lock');
  f.window.dispatchEvent({type:'storage',key:'cherryplus.auth.version',newValue:'external-lock'});assertLocked(f);
  const before=f.states.length;f.window.dispatchEvent({type:'storage',key:'cherryplus.auth.version',newValue:'external-lock'});
  assert.equal(f.states.length,before);
});

test('removing or clearing the current auth version locks the authenticated document',async()=>{
  for(const clear of [false,true]){
    const data=new Map(),storage={getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)};
    const f=fixture({browser:true,locks:{request:(name,fn)=>fn()},storage});await f.login();
    data.delete('cherryplus.auth.version');
    f.window.dispatchEvent({type:'storage',key:clear?null:'cherryplus.auth.version',newValue:null});
    assertLocked(f);
  }
});
