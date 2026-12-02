const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const source=readFileSync(join(__dirname,'../paper-orders-view.js'),'utf8');
function fixture(response) {
  const nodes=new Map(),calls=[];
  const make=()=>({hidden:false,value:'',children:[],textContent:'',addEventListener(){},replaceChildren(){this.children=[];},append(...items){this.children.push(...items);}});
  const get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id);};
  runInNewContext(source,{
    document:{getElementById:get,createElement:make},addEventListener(){},
    accountDevice:{credential:()=> 'fixture-only'},AbortSignal,
    fetch:async(url,options)=>{calls.push({url,options});return response;},
  });
  return {get,calls,refresh:()=>get('history-refresh').onclick()};
}
for(const status of [200,404])test(`HTML ${status} response gives API guidance without parser details or retry`,async()=>{
  const app=fixture(new Response('<!DOCTYPE html><body>fixture private response</body>',{status}));
  await app.refresh();
  assert.match(app.get('history-state').textContent,/API.*로컬 서버/);
  assert.doesNotMatch(app.get('history-state').textContent,/Unexpected|DOCTYPE|private response|조회 완료/);
  assert.equal(app.get('history-tables').children.length,0);
  assert.equal(app.calls.length,1);
  assert.equal(app.calls[0].options.method,'GET');
});
test('invalid JSON and null payload do not show successful empty history',async()=>{
  for(const body of ['{broken','null']){
    const app=fixture(new Response(body));await app.refresh();
    assert.match(app.get('history-state').textContent,/API/);
    assert.doesNotMatch(app.get('history-state').textContent,/조회 완료/);
    assert.equal(app.get('history-tables').children.length,0);
  }
});
test('API JSON authorization error is preserved',async()=>{
  const app=fixture(Response.json({error:'PIN 로그인 후 조회하세요.'},{status:401}));await app.refresh();
  assert.equal(app.get('history-state').textContent,'PIN 로그인 후 조회하세요.');
});
test('successful API JSON renders verified empty history normally',async()=>{
  const app=fixture(Response.json({orders:[],fills:[]}));await app.refresh();
  assert.equal(app.get('history-state').textContent,'키움 모의계좌 조회 완료 · KRX');
  assert.equal(app.get('history-tables').children.length,4);
});
