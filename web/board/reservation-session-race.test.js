const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const vm = require("node:vm");
const source = readFileSync(require.resolve("../reservation-client.js"), "utf8");

const details = {name:"테스트",code:"023160",side:"매수",qty:1,price:18080,type:"지정가",date:"2026-11-26",time:"09:05"};
const row = {id:"fixture-id",version:2,status:"dry_run",details};

function fixture() {
  const elements = new Map(), requests = [], listeners = new Map(), events = [];
  const button = {disabled:false};
  let confirmations = 0, prompts = 0;
  function element() {
    return {children:[],dataset:{},textContent:"",value:"",querySelector:()=>button,
      append(...children){this.children.push(...children);},replaceChildren(){this.children=[];},focus(){},select(){}};
  }
  function el(id) {
    if (!elements.has(id)) elements.set(id,element());
    return elements.get(id);
  }
  class Event {
    constructor(type,options) {this.type=type;this.detail=options?.detail;}
  }
  class FixtureDate extends Date {
    static now() {return Date.parse("2026-11-26T09:05:30+09:00");}
  }
  const window = {
    setInterval(){},
    addEventListener(type,listener) {
      if (!listeners.has(type)) listeners.set(type,[]);
      listeners.get(type).push(listener);
    },
    dispatchEvent(event) {
      events.push(event.type);
      for (const listener of listeners.get(event.type) || []) listener(event);
    },
    confirm(){confirmations++;return true;},
    prompt(){prompts++;return "00012";}
  };
  const context = {
    document:{getElementById:el,createElement:element,addEventListener(){}},window,Event,CustomEvent:Event,Date:FixtureDate,AbortSignal,
    fetch(path,options) {
      let resolve, reject;
      const response = new Promise((res,rej)=>{resolve=res;reject=rej;});
      requests.push({path,method:options.method,body:options.body && JSON.parse(options.body),
        reply(status,body={}){resolve({ok:status>=200 && status<300,status,json:async()=>body});},reject});
      return response;
    }
  };
  const client = vm.runInNewContext(source+"; CherryReservations.attach({sessionChanged(){}});",context);
  return {client,el,button,requests,events,emit:type=>window.dispatchEvent(new Event(type)),
    status:()=>el("reservation-status").textContent,confirmations:()=>confirmations,prompts:()=>prompts,
    refresh:()=>el("reservation-refresh").onclick(),logout:()=>el("reservation-logout").onclick(),
    submit(pin="012345") {
      el("reservation-pin").value=pin;
      const form=el("reservation-login");
      return form.onsubmit({preventDefault(){},currentTarget:form});
    }};
}

async function open(f,rows=[]) {
  const loading=f.refresh();
  f.requests.at(-1).reply(200,{rows,scheduledPaperAvailable:true});
  await loading;
  assert.equal(f.client.signedIn(),true);
}

function assertLocked(f) {
  assert.equal(f.client.signedIn(),false);
  assert.equal(f.client.canSchedulePaper(),false);
  assert.equal(f.el("reservation-login").hidden,false);
  assert.equal(f.el("reservation-tools").hidden,true);
  assert.equal(f.el("reservation-list").children.length,0);
}

function nextRequest() {
  return new Promise(resolve=>setImmediate(resolve));
}

test("late unlock success cannot publish a ticket or release the new login button",async()=>{
  const f=fixture();
  const stale=f.submit();
  assert.equal(f.requests[0].path,"/api/device-pin");
  f.emit("unified-locked");
  assertLocked(f);
  assert.equal(f.button.disabled,false);
  const fresh=f.submit("654321");
  const freshStatus=f.status();
  f.requests[0].reply(200,{ticket:"stale"});
  await stale;
  assertLocked(f);
  assert.equal(f.button.disabled,true);
  assert.equal(f.status(),freshStatus);
  assert.equal(f.el("reservation-pin").value,"654321");
  assert.deepEqual(f.events,["unified-locked"]);
  assert.deepEqual(f.requests.map(r=>r.method),["POST","POST"]);
  f.requests[1].reply(200,{ticket:"fresh"});
  await nextRequest();
  assert.equal(f.requests[2].method,"GET");
  assert.equal(f.el("reservation-pin").value,"654321");
  f.requests[2].reply(200,{rows:[]});
  await fresh;
  assert.equal(f.client.signedIn(),true);
  assert.equal(f.el("reservation-pin").value,"");
  assert.equal(f.button.disabled,false);
  assert.match(f.status(),/서버 예약 0건/);
});

test("PIN rotation preserves its status against late login failure and list success",async()=>{
  const f=fixture();
  const loading=f.refresh();
  const login=f.submit();
  f.emit("pin-rotated");
  f.requests[0].reply(200,{rows:[row],scheduledPaperAvailable:true});
  f.requests[1].reply(401,{error:"stale"});
  await Promise.all([loading,login]);
  assertLocked(f);
  assert.equal(f.button.disabled,false);
  assert.equal(f.el("reservation-pin").value,"012345");
  assert.match(f.status(),/새 PIN/);
  assert.deepEqual(f.requests.map(r=>r.method),["GET","POST"]);
});

test("late GET cannot restore a locked list",async()=>{
  const f=fixture();
  await open(f,[row]);
  const loading=f.refresh();
  f.emit("unified-locked");
  const status=f.status();
  f.requests[1].reply(200,{rows:[row],scheduledPaperAvailable:true});
  await loading;
  assertLocked(f);
  assert.equal(f.status(),status);
  assert.deepEqual(f.requests.map(r=>r.method),["GET","GET"]);
});

for (const status of [200,409,401,503]) {
  test(`late save ${status} leaves the new login intact`,async()=>{
    const f=fixture();
    await open(f);
    const saving=f.client.save(row.id,null,details,true);
    assert.equal(await f.client.save(row.id,null,details,true),false);
    assert.deepEqual(f.requests[1].body,{id:row.id,version:null,details,approvePaper:true});
    f.emit("pin-rotated");
    const login=f.submit("654321");
    f.requests[2].reply(200,{ticket:"fresh"});
    await nextRequest();
    f.requests[1].reply(status,{error:"stale"});
    assert.equal(await saving,false);
    assert.equal(f.button.disabled,true);
    assert.match(f.status(),/PIN 확인 중/);
    assert.deepEqual(f.requests.map(r=>r.method),["GET","POST","POST","GET"]);
    f.requests[3].reply(200,{rows:[row]});
    await login;
    assert.equal(f.el("reservation-list").children.length,1);
    assert.equal(f.el("reservation-pin").value,"");
    assert.equal(f.requests.filter(r=>r.method==="POST" && r.path==="/api/reservations").length,1);
  });
}

test("confirmed save returns success when its follow-up GET loses authentication",async()=>{
  const f=fixture();
  await open(f,[row]);
  const saving=f.client.save(row.id,row.version,details);
  assert.deepEqual(f.requests[1].body,{id:row.id,version:row.version,details});
  f.requests[1].reply(200,{});
  await nextRequest();
  f.requests[2].reply(401);
  assert.equal(await saving,true);
  assertLocked(f);
  assert.match(f.status(),/PIN 로그인이 필요/);
  assert.deepEqual(f.requests.map(r=>r.method),["GET","PATCH","GET"]);
});

for (const failure of [429,422,503,"transport"]) {
  test(`failed remote logout and unlock ${failure} keep a potentially valid cookie from reopening the UI`,async()=>{
    const f=fixture();
    await open(f,[row]);
    const saving=f.client.save(row.id,row.version,details);
    const logout=f.logout();
    assertLocked(f);
    assert.match(f.status(),/로그아웃 중/);
    assert.deepEqual(f.requests[2].body,{action:"logout"});
    await f.logout();
    f.requests[2].reject(new Error("fixture logout failure"));
    await logout;
    assert.match(f.status(),/서버 세션 해제는 확인되지 않았습니다/);
    const login=f.submit();
    f.emit("pageshow");
    f.refresh();
    assert.equal(await f.client.save(row.id,null,details),false);
    assert.deepEqual(f.requests.map(r=>r.method),["GET","PATCH","POST","POST"]);
    if (failure==="transport") f.requests[3].reject(new Error("fixture login failure"));
    else f.requests[3].reply(failure);
    await login;
    const lockedStatus=f.status();
    f.requests[1].reply(200,{});
    assert.equal(await saving,false);
    f.emit("pageshow");
    f.refresh();
    assert.equal(await f.client.save(row.id,null,details),false);
    assertLocked(f);
    assert.equal(f.status(),lockedStatus);
    assert.equal(f.button.disabled,false);
    assert.equal(f.el("reservation-pin").value,"012345");
    assert.deepEqual(f.requests.map(r=>r.method),["GET","PATCH","POST","POST"]);
    const fresh=f.submit("654321");
    f.requests[4].reply(200,{ticket:"fresh"});
    await nextRequest();
    f.requests[5].reply(200,{rows:[row]});
    await fresh;
    assert.equal(f.client.signedIn(),true);
    assert.equal(f.el("reservation-pin").value,"");
    assert.deepEqual(f.requests.map(r=>r.method),["GET","PATCH","POST","POST","POST","GET"]);
  });
}

for (const paperOrder of [undefined,{state:"unknown"}]) {
  const actionName=paperOrder?"refresh":"preview";
  test(`lock suppresses follow-up from paper ${actionName}`,async()=>{
    const f=fixture();
    await open(f,[{...row,paperOrder}]);
    const action=f.el("reservation-list").children[0].children.find(child=>child.onclick);
    const checking=action.onclick();
    f.emit("unified-locked");
    const status=f.status();
    f.requests[1].reply(200,paperOrder?{candidates:[{number:"00012",time:"090517"}]}:{confirmation:"fixture"});
    await checking;
    await action.onclick();
    assertLocked(f);
    assert.equal(f.status(),status);
    assert.equal(action.disabled,true);
    assert.equal(f.confirmations(),0);
    assert.equal(f.prompts(),0);
    assert.deepEqual(f.requests.map(r=>r.path),["/api/reservations","/api/paper-orders?action=reservation-"+actionName]);
  });
}

test("an explicitly confirmed submit is sent once and its late failure starts no refresh",async()=>{
  const f=fixture();
  await open(f,[row]);
  const action=f.el("reservation-list").children[0].children.find(child=>child.onclick);
  const ordering=action.onclick();
  f.requests[1].reply(200,{confirmation:"fixture"});
  await nextRequest();
  assert.equal(f.confirmations(),1);
  assert.equal(f.requests[2].path,"/api/paper-orders?action=reservation-submit");
  assert.deepEqual(f.requests[2].body,{id:row.id,version:row.version,confirmation:"fixture"});
  await action.onclick();
  f.emit("pin-rotated");
  const status=f.status();
  f.requests[2].reject(new Error("fixture transport failure after submit"));
  await ordering;
  assertLocked(f);
  assert.equal(f.status(),status);
  assert.deepEqual(f.requests.map(r=>r.method),["GET","POST","POST"]);
});
