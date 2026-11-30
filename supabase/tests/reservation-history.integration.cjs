const test=require("node:test");
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const {readFileSync}=require("node:fs");
const endpoint=require("../../web/api/reservation-history");

// This fixture installs stand-ins for pg_net and pg_cron only in the disposable CI service.
function sql(statement) {
  return execFileSync("psql",["-XAtq","-v","ON_ERROR_STOP=1"],{input:statement,encoding:"utf8"}).trim();
}
const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ledger="cherrypulse_private.reservation_paper_orders";
const id="00000000-0000-4000-8000-000000000019";
const quote=value=>"'"+String(value).replaceAll("'","''")+"'";

test("scheduled callback reconciles without a phone or order endpoint",async t=>{
  assert.equal(process.env.PGHOST,"localhost");
  assert.equal(process.env.GITHUB_ACTIONS,"true");
  const auth="isolated-observer";
  process.env.CHERRYPLUS_DEVICE_RPC_KEY=auth;
  sql(`create schema net; create schema cron;
    create table net.fixture_requests(body jsonb);
    create function net.http_post(url text,body jsonb,timeout_milliseconds integer) returns bigint language sql as $$
      insert into net.fixture_requests values(body) returning 1::bigint $$;
    create table cron.fixture_jobs(name text,schedule text,command text);
    create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.fixture_jobs values($1,$2,$3) returning 1::bigint$$;
    do $$begin execute replace(pg_get_functiondef('public.cp_poll_paper(uuid,text,jsonb)'::regprocedure),
      '78d2fd4acb568ead49c941a3f15e0232a0a62b226e53aeddca937041aa58bf29',encode(sha256(convert_to('${auth}','UTF8')),'hex')); end$$;`);
  sql(readFileSync("supabase/migrations/20261130093100_schedule_reservation_history.sql","utf8").replace(/^\uFEFF/,""));
  assert.equal(sql("select schedule from cron.fixture_jobs where name='cherryplus-reservation-history'"),"40 2,6 * * *");
  const day=sql("select (now() at time zone 'Asia/Seoul')::date");
  const details={name:"fixture",code:"023160",side:"매수",qty:1,type:"지정가",price:10000,date:day,time:"09:00"};
  const stored=quote(JSON.stringify(details));
  sql(`insert into cherrypulse_private.reservations(owner_id,id,details,original_details,execute_at)
    values('${owner}','${id}',${stored},${stored},now());
    insert into ${ledger}(owner_id,reservation_id,trade_day,state,started_at,broker_number)
    values('${owner}','${id}','${day}','accepted',now(),'00012');`);
  t.after(()=>sql(`delete from ${ledger} where reservation_id='${id}';delete from cherrypulse_private.reservations where id='${id}';`));
  function tick() {
    sql("truncate net.fixture_requests; select cherrypulse_private.poll_reservation_history()");
    return sql("select body->>'key' from net.fixture_requests");
  }
  const key=tick(); assert.ok(key);
  const state=()=>sql(`select state from ${ledger} where reservation_id='${id}'`);
  const poll=data=>JSON.parse(sql(`select public.cp_poll_paper('${key}','${auth}',${data===null?"null":quote(JSON.stringify(data))+"::jsonb"})`));
  let fails=true, fills=[];
  const order={stk_cd:"023160",ord_no:"00012",ord_qty:"1",ord_uv:"10000",ord_tm:"090001",io_tp_nm:"매수",cntr_qty:"0",ord_remnq:"1"};
  t.mock.method(global,"fetch",async(url,options)=>{
    if (url.endsWith("/rpc/cp_poll_paper")) {
      const body=JSON.parse(options.body);assert.equal(body.p_key,key);
      return Response.json(poll(body.p_data));
    }
    if (url.endsWith("/oauth2/token")) return Response.json({return_code:0,token:"fixture"});
    assert.equal(url,"https://mockapi.kiwoom.com/api/dostk/acnt");
    if (fails) throw Error("fixture offline");
    if (options.headers["api-id"]==="kt00007") return Response.json({return_code:0,acnt_ord_cntr_prps_dtl:[order]});
    assert.equal(options.headers["api-id"],"ka10076");
    return Response.json({return_code:0,cntr:fills});
  });
  async function run() {
    const res={setHeader(){},status(n){this.code=n;return this;},end(){}};
    await endpoint({method:"POST",headers:{},body:{key}},res);
    return res.code;
  }
  assert.equal(await run(),503);assert.equal(state(),"accepted");
  fails=false;assert.equal(tick(),key);assert.equal(await run(),204);assert.equal(state(),"unfilled");
  assert.equal(sql(`select accepted_source from ${ledger} where observation_key='${key}'`),"kt00007.ord_tm");
  const stale={number:"00012",state:"unfilled",executed:0,remaining:1};
  assert.ok(poll(stale).ok);
  fills=[{...order,ord_no:"00013",orig_ord_no:"00012",io_tp_nm:"+매수정정",cntr_qty:"1",oso_qty:"0",ord_pric:"10100"}];
  assert.equal(await run(),204);assert.equal(state(),"filled");assert.equal(tick(),"");
  assert.equal(poll(stale).status,409);
  assert.equal(sql(`select concat_ws('/',broker_number,executed,remaining) from ${ledger} where observation_key='${key}'`),"00012/1/0");
  sql(`update ${ledger} set state='accepted',executed=null,remaining=null where observation_key='${key}'`);
  fills=[{...order,ord_no:"00014",orig_ord_no:"00012",io_tp_nm:"+매수취소",ord_stt:"취소완료",oso_qty:"0"}];
  assert.equal(await run(),204);assert.equal(state(),"cancelled");assert.equal(tick(),"");
  assert.equal(poll(stale).status,409);
  sql(`update ${ledger} set state='unknown',broker_number=null where observation_key='${key}'`);
  assert.equal(tick(),"");assert.equal(await run(),409);assert.equal(state(),"unknown");
});
