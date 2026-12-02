const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {randomUUID}=require('node:crypto');
const vm=require('node:vm');
const prefix='cherryplus.reservation.v1.';
const draft={name:'삼성전자',code:'005930',side:'매수',qty:1,type:'지정가',price:70000,date:'2026-12-02',time:'09:05'};
const response=(body={},status=200)=>({ok:status===200,status,json:async()=>body});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
function dashboard(fetcher=()=>response({rows:[],scheduledPaperAvailable:true})){
  const elements=new Map(),listeners=new Map(),calls=[];
  function node(id=''){
    const handlers=new Map();
    return {id,value:'',defaultValue:'',hidden:false,disabled:false,checked:false,children:[],textContent:'',dataset:{},style:{},
      classList:{toggle(){}},focus(){},select(){},setSelectionRange(){},
      append(...items){this.children.push(...items);},replaceChildren(){this.children=[];this.textContent='';},
      querySelector(){return this.button ||= node();},
      addEventListener(type,fn){if(!handlers.has(type))handlers.set(type,[]);handlers.get(type).push(fn);},
      dispatchEvent(event){for(const fn of handlers.get(event.type)||[])fn({...event,target:this});},
    };
  }
  const el=id=>{if(!elements.has(id))elements.set(id,node(id));return elements.get(id);};
  for(const [id,value] of Object.entries({'quantity':'1','price':'70000','cash':'1000000','cash-reserve':'0','order-type':'지정가','direction':'매수','schedule':'reserved','schedule-time':'09:05'})){el(id).value=value;el(id).defaultValue=value;}
  const raw=JSON.stringify(draft),storage={[prefix+'normal']:raw,[prefix+'broken']:'broken-private-source','other-key':'preserve'};
  Object.defineProperties(storage,{getItem:{value:key=>storage[key]??null},setItem:{value:(key,value)=>{storage[key]=value;}},removeItem:{value:key=>{delete storage[key];}}});
  const window={setInterval(){},confirm:()=>true,
    addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},
    dispatchEvent(event){for(const fn of listeners.get(event.type)||[])fn(event);}};
  const RealDate=Date;
  class FixedDate extends RealDate{constructor(...args){super(...(args.length?args:['2026-12-01T00:00:00Z']));}static now(){return +new RealDate('2026-12-01T00:00:00Z');}}
  const context=vm.createContext({window,localStorage:storage,document:{getElementById:el,createElement:()=>node(),querySelectorAll:()=>[],addEventListener(){}},
    location:{hash:'#orders'},Date:FixedDate,crypto:{randomUUID},Intl,AbortSignal,
    Event:class{constructor(type){this.type=type;}},CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail;}},
    fetch:async(url,options)=>{const call={url,method:options.method,body:options.body?JSON.parse(options.body):null};calls.push(call);return fetcher(call);}});
  for(const file of ['reservation-drafts.js','log-view.js'])vm.runInContext(readFileSync(require.resolve('./'+file),'utf8'),context,{filename:file});
  for(const file of ['reservation-client.js','dashboard.js'])vm.runInContext(readFileSync(require.resolve('../'+file),'utf8'),context,{filename:file});
  return {el,storage,raw,calls,context,emit:type=>window.dispatchEvent({type}),refresh:()=>el('reservation-refresh').onclick(),
    login:()=>el('reservation-login').onsubmit({preventDefault(){},currentTarget:el('reservation-login')})};
}
test('actual dashboard renders recovered drafts through login/lock callbacks while preserving damaged source',async()=>{
  const f=dashboard();assert.match(f.el('home-drafts').textContent,/초안 1건.*확인 필요한 초안 1건/);
  await f.refresh();assert.equal(f.el('reservation-tools').hidden,false);
  f.emit('unified-locked');assert.equal(f.el('reservation-tools').hidden,true);
  assert.equal(f.el('reservation-list').children.length,0);
  assert.match(f.el('home-drafts').textContent,/초안 1건.*확인 필요한 초안 1건/);
  assert.equal(f.storage[prefix+'broken'],'broken-private-source');assert.equal(f.storage['other-key'],'preserve');
  assert.ok(!JSON.stringify(f.el('draft-list')).includes('broken-private-source'));
});
test('recovered draft remains editable and cancellable after session lock without server mutation',async()=>{
  const f=dashboard();await f.refresh();f.emit('unified-locked');
  const card=f.el('draft-list').children[1];card.children[1].onclick();
  assert.equal(f.el('symbol').value,'005930');assert.equal(f.el('schedule').disabled,true);
  assert.equal(f.el('confirm-server').hidden,true);
  card.children[3].onclick();assert.equal(f.storage[prefix+'normal'],undefined);
  assert.equal(f.storage[prefix+'broken'],'broken-private-source');assert.equal(f.calls.filter(c=>c.method!=='GET').length,0);
});
test('dashboard confirmation ignores late server save after lock and never repeats POST',async()=>{
  const late=deferred(),f=dashboard(c=>c.method==='POST'?late.promise:response({rows:[]}));
  await f.refresh();
  f.el('stock-name').value=draft.name;f.el('symbol').value=draft.code;f.el('schedule-date').value=draft.date;
  f.el('preview').onclick();assert.equal(f.el('confirm-server').hidden,false);
  const saving=f.el('confirm-server').onclick();assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
  f.emit('unified-locked');late.resolve(response({}));await saving;
  assert.equal(f.el('reservation-tools').hidden,true);assert.equal(f.el('confirm-server').hidden,true);
  assert.match(f.el('feedback').textContent,/잠겼습니다/);assert.equal(f.calls.length,2);
  assert.equal(f.storage[prefix+'normal'],f.raw);
});
test('fresh login preserves recovered drafts and existing browser log size guard in one runtime',async()=>{
  const f=dashboard(c=>response(c.method==='GET'?{rows:[]}:{ticket:'fixture'}));
  f.emit('unified-locked');f.el('reservation-pin').value='123456';await f.login();
  assert.equal(f.el('reservation-tools').hidden,false);assert.equal(f.el('reservation-pin').value,'');
  assert.equal(f.storage[prefix+'normal'],f.raw);
  const summary=f.context.CherryPulseLogView.parseLogText('{"symbol":"005930"}');assert.equal(summary.lines,1);
  assert.throws(()=>f.context.CherryPulseLogView.parseLogText('한'.repeat(350000)),e=>e.code==='LOG_TOO_LARGE');
  assert.deepEqual(f.calls.map(c=>c.method),['POST','GET']);
});

for(const oldStatus of [200,503])test(`obsolete save ${oldStatus} cannot release or overwrite a new save after relogin`,async()=>{
  const old=deferred(),fresh=deferred();let saves=0;
  const f=dashboard(c=>c.url==='/api/device-pin'?response({ticket:'fresh'}):c.method==='POST'?(++saves===1?old.promise:fresh.promise):response({rows:[]}));
  function prepare(qty){f.el('stock-name').value=draft.name;f.el('symbol').value=draft.code;f.el('quantity').value=String(qty);f.el('schedule-date').value=draft.date;f.el('preview').onclick();}
  await f.refresh();prepare(1);const first=f.el('confirm-server').onclick();
  f.emit('unified-locked');f.el('reservation-pin').value='123456';await f.login();
  prepare(2);const second=f.el('confirm-server').onclick();
  const before=f.el('feedback').textContent;assert.equal(f.el('confirm-server').disabled,true);
  old.resolve(response({},oldStatus));await first;
  assert.equal(f.el('confirm-server').disabled,true);assert.equal(f.el('feedback').textContent,before);assert.equal(f.el('quantity').value,'2');
  fresh.resolve(response({}));await second;
  assert.equal(f.el('confirm-server').disabled,false);assert.match(f.el('feedback').textContent,/서버 예약을 저장했습니다/);
  assert.equal(saves,2);
});

test('locking an in-flight server edit preserves the unconfirmed save notice after form cleanup',async()=>{
  const late=deferred(),row={id:'server-row',version:1,status:'scheduled',details:draft};
  const f=dashboard(c=>c.method==='PATCH'?late.promise:response({rows:[row]}));await f.refresh();
  f.el('reservation-list').children[0].children[3].onclick();f.el('preview').onclick();
  const saving=f.el('confirm-server').onclick();f.emit('unified-locked');
  assert.match(f.el('feedback').textContent,/이전 저장의 서버 반영 여부/);
  late.resolve(response({}));await saving;
  assert.match(f.el('feedback').textContent,/이전 저장의 서버 반영 여부/);assert.equal(f.el('confirm-server').hidden,true);
  assert.equal(f.calls.filter(c=>c.method==='PATCH').length,1);
});

test('reservation retrieval shows idle, loading and accepted receipt time in KST',async()=>{
  const pending=deferred(),f=dashboard(()=>pending.promise),sync=f.el('reservation-sync');
  assert.equal(sync.dataset.state,'idle');assert.match(sync.textContent,/조회 전/);
  const query=f.refresh();assert.equal(sync.dataset.state,'loading');assert.ok(!sync.textContent.includes('KST'));
  pending.resolve(response({rows:[]}));await query;
  assert.equal(sync.dataset.state,'ready');assert.match(sync.textContent,/마지막 성공 수신.*2026.*KST/);assert.match(sync.textContent,/ (?:0?9:00:00|0?9시 0분 0초) KST$/);
});
test('failed retrieval distinguishes an unqueried list from a previous successful receipt',async()=>{
  let succeed=false;const f=dashboard(()=>response(succeed?{rows:[]}:{},succeed?200:503)),sync=f.el('reservation-sync');
  await f.refresh();assert.equal(sync.dataset.state,'error');assert.ok(!sync.textContent.includes('KST'));
  succeed=true;await f.refresh();const accepted=sync.textContent.split('마지막 성공 수신 ')[1];
  succeed=false;await f.refresh();assert.equal(sync.dataset.state,'error');assert.match(sync.textContent,/현재 상태 미확인/);assert.ok(sync.textContent.endsWith(accepted));
});
test('lock or unauthorized retrieval clears last-session receipt metadata',async()=>{
  let unauthorized=false;const f=dashboard(()=>response(unauthorized?{}:{rows:[]},unauthorized?401:200)),sync=f.el('reservation-sync');
  await f.refresh();assert.equal(sync.dataset.state,'ready');
  unauthorized=true;await f.refresh();assert.equal(sync.dataset.state,'locked');assert.ok(!sync.textContent.includes('KST'));
  unauthorized=false;f.el('reservation-pin').value='123456';await f.login();assert.equal(sync.dataset.state,'ready');
  f.emit('unified-locked');assert.equal(sync.dataset.state,'locked');assert.ok(!sync.textContent.includes('KST'));
});
test('out-of-order failure cannot replace newer successful retrieval metadata',async()=>{
  const old=deferred();let requests=0;
  const f=dashboard(()=>++requests===1?old.promise:response({rows:[]})),sync=f.el('reservation-sync');
  const first=f.refresh();await f.refresh();const newest=sync.textContent;
  old.resolve(response({},503));await first;
  assert.equal(sync.dataset.state,'ready');assert.equal(sync.textContent,newest);
});
test('late successful retrieval after lock cannot restore receipt timestamp',async()=>{
  const old=deferred(),f=dashboard(()=>old.promise),sync=f.el('reservation-sync');
  const query=f.refresh();f.emit('unified-locked');const locked=sync.textContent;
  old.resolve(response({rows:[]}));await query;
  assert.equal(sync.dataset.state,'locked');assert.equal(sync.textContent,locked);assert.ok(!sync.textContent.includes('KST'));
});
