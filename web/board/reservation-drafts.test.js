const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const drafts = require('./reservation-drafts');
const row = {name:'삼성전자',code:'005930',side:'매수',qty:1,type:'지정가',price:70000,date:'2020-02-29',time:'09:05'};
function storage(entries) {
  const data = {...entries};
  Object.defineProperties(data, {
    getItem:{value:key=>data[key] ?? null},
    removeItem:{value:key=>{delete data[key];}},
  });
  return data;
}
const key = suffix => drafts.prefix + suffix;
test('draft recovery preserves sorted normal entries, old dates, market null and unrelated storage',()=>{
  const data = storage({[key('b')]:JSON.stringify({...row,type:'시장가',price:null}),[key('a')]:JSON.stringify(row),[key('c')]:'private broken value',unrelated:'keep'});
  const before = JSON.stringify(data), result=drafts.read(data);
  assert.equal(result.ok,true); assert.equal(result.invalid,1);
  assert.deepEqual(result.rows.map(r=>r.key),[key('a'),key('b')]);
  assert.equal(result.rows[0].original,data[key('a')]);
  assert.equal(JSON.stringify(data),before);
});
test('invalid structure, numeric strings, impossible date/time and unsafe quantities stay excluded',()=>{
  const invalid=[null,[],{},'text',{...row,code:5930},{...row,qty:'1'},{...row,qty:0},
    {...row,qty:Number.MAX_SAFE_INTEGER+1},{...row,price:'70000'},{...row,price:0},
    {...row,type:'시장가',price:0},{...row,type:'other'},{...row,side:'other'},
    {...row,date:'2026-02-29'},{...row,date:'2026-13-01'},{...row,date:'0000-01-01'},
    {...row,time:'24:00'},{...row,time:'09:60'},{...row,name:''}];
  const result=drafts.read(storage(Object.fromEntries(invalid.map((r,i)=>[key(i),JSON.stringify(r)]))));
  assert.equal(result.ok,true); assert.equal(result.invalid,invalid.length); assert.deepEqual(result.rows,[]);
});
test('empty storage differs from enumeration and per-key read failures',()=>{
  assert.deepEqual(drafts.read(storage({})),{ok:true,rows:[],invalid:0});
  const denied=new Proxy({}, {ownKeys(){throw Error('denied');}});
  assert.deepEqual(drafts.read(denied),{ok:false,rows:[],invalid:null});
  const data=storage({[key('a')]:JSON.stringify(row),[key('b')]:'bad'});
  const partlyDenied=new Proxy(data,{get(target,name){if(name==='getItem')return k=>{if(k===key('b'))throw Error('denied');return target.getItem(k);};return target[name];}});
  assert.deepEqual(drafts.read(partlyDenied),{ok:false,rows:[],invalid:null});
});
function renderFixture(data) {
  const elements=new Map(), edits=[];
  const element=()=>({children:[],textContent:'',append(...v){this.children.push(...v);},replaceChildren(){this.children=[];this.textContent='';}});
  const el=id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);};
  const source=readFileSync(require.resolve('../dashboard.js'),'utf8');
  const fn=source.slice(source.indexOf('function renderDrafts()'),source.indexOf('function orderInputChanged'));
  const context={CherryReservationDrafts:drafts,localStorage:data,document:{createElement:element},el,money:n=>n,window:{confirm:()=>true},editing:null,finishEdit(){},editDraft:(...args)=>edits.push(args)};
  vm.runInNewContext(fn+';renderDrafts();',context);
  return {el,edits,render:()=>vm.runInNewContext('renderDrafts()',context)};
}
test('actual draft renderer keeps edit/cancel wiring and detects concurrent writes',()=>{
  const original=JSON.stringify(row), data=storage({[key('a')]:original,[key('bad')]:'secret-broken-json'});
  const f=renderFixture(data), list=f.el('draft-list');
  assert.match(f.el('home-drafts').textContent,/1건/);
  assert.equal(list.children.length,2);
  const card=list.children[1]; card.children[1].onclick();
  assert.equal(f.edits[0][0],key('a')); assert.equal(f.edits[0][1],original);
  data[key('a')]=JSON.stringify({...row,qty:2}); card.children[3].onclick();
  assert.match(f.el('feedback').textContent,/다른 창/); assert.ok(data[key('a')]);
  list.children[1].children[3].onclick(); assert.equal(data[key('a')],undefined);
  assert.equal(data[key('bad')],'secret-broken-json');
  assert.ok(!JSON.stringify(list).includes('secret-broken-json'));
});
test('renderer distinguishes inaccessible storage and preserves existing input hints and script order',()=>{
  const f=renderFixture(new Proxy({}, {ownKeys(){throw Error('denied');}}));
  assert.match(f.el('home-drafts').textContent,/조회 실패/);
  const html=readFileSync(require.resolve('../index.html'),'utf8');
  assert.match(html,/<input id="device-confirm"[^>]*inputmode="numeric"/);
  assert.match(html,/<input id="cash"[^>]*placeholder="직접 입력"/);
  assert.ok(html.indexOf('/board/reservation-drafts.js')<html.indexOf('/dashboard.js'));
});
