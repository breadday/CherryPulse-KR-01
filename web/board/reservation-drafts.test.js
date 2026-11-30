const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const vm = require("node:vm");
const {prefix, read} = require("./reservation-drafts.js");

const limit = {code: "005930", name: "삼성전자", qty: 2, type: "지정가", price: 18080, side: "매수", date: "2024-02-29", time: "09:05"};
const market = {...limit, type: "시장가", price: null, side: "매도"};
const key = suffix => prefix + suffix;

function storage(values = {}) {
  const result = {...values};
  Object.defineProperties(result, {
    getItem: {value: name => Object.hasOwn(result, name) ? result[name] : null},
    setItem: {value: (name, value) => {result[name] = value;}},
    removeItem: {value: name => {delete result[name];}}
  });
  return result;
}

test("valid drafts retain their sorted keys, original strings, and row structure", () => {
  const first = JSON.stringify(limit, null, 2);
  const last = JSON.stringify(market);
  const values = {[key("z")]: last, [key("bad")]: "{비공개", other: "{", [key("a")]: first};
  const store = storage(values);
  assert.deepEqual(read(() => store), {ok: true, invalidCount: 1, entries: [
    {key: key("a"), original: first, row: limit},
    {key: key("z"), original: last, row: market}
  ]});
  assert.deepEqual({...store}, values);
});

test("invalid rows are counted individually without coercing numbers", () => {
  const invalid = ["{", "null", "[]", "true", "{}", ...[
    {name: []}, {name: " "}, {date: "2026-02-29"}, {date: "2026-04-31"}, {date: "2026-2-01"},
    {time: "24:00"}, {time: "09:60"}, {time: "9:05"}, {code: 123456}, {code: "00593"},
    {side: "BUY"}, {type: "LIMIT"}, {qty: "2"}, {qty: 0}, {qty: 1.5}, {qty: 2 ** 53},
    {price: "18080"}, {price: 0}, {price: 1.5}, {price: 2 ** 53}, {price: null},
    {type: "시장가", price: 1}, {type: "시장가", price: undefined}
  ].map(change => JSON.stringify({...limit, ...change}))];
  const store = storage(Object.fromEntries(invalid.map((raw, index) => [key(index), raw])));
  assert.deepEqual(read(() => store), {ok: true, entries: [], invalidCount: invalid.length});
  assert.deepEqual(read(() => storage({unrelated: "{"})), {ok: true, entries: [], invalidCount: 0});
});

test("storage acquisition, enumeration, and mid-read failures leave totals unknown", () => {
  function denied() {throw new Error("private storage error");}
  const store = storage({[key("a")]: JSON.stringify(limit), [key("b")]: "{"});
  assert.deepEqual(read(denied), {ok: false});
  assert.deepEqual(read(() => new Proxy(store, {ownKeys: denied})), {ok: false});
  assert.deepEqual(read(() => ({...store, getItem(name) {
    if (name === key("b")) denied();
    return store.getItem(name);
  }})), {ok: false});
});

function dashboardFixture(store) {
  const elements = new Map();
  const listeners = new Map();
  function element() {
    return {
      value: "", defaultValue: "", style: {}, children: [], textContent: "",
      addEventListener() {}, focus() {},
      append(...items) {this.children.push(...items);},
      replaceChildren() {this.children = []; this.textContent = "";}
    };
  }
  function el(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  class FixedDate extends Date {
    constructor(...args) {super(...(args.length ? args : ["2026-11-30T00:00:00Z"]));}
  }
  const context = {
    Date: FixedDate,
    document: {getElementById: el, querySelectorAll: () => [], createElement: element},
    window: {addEventListener: (event, listener) => listeners.set(event, listener), confirm: () => true},
    location: {hash: ""}, crypto: {randomUUID: () => "uuid"},
    CherryReservations: {attach: () => ({signedIn: () => false})},
    get localStorage() {return store();}
  };
  const html = readFileSync(require.resolve("../index.html"), "utf8");
  assert.match(html, /<script src="\/board\/reservation-drafts\.js"><\/script>\s*<script src="\/dashboard\.js"><\/script>/);
  assert.match(html, /id="home-draft-warning"/);
  for (const path of ["./reservation-drafts.js", "../dashboard.js"]) {
    vm.runInNewContext(readFileSync(require.resolve(path), "utf8"), context);
  }
  return {el, refresh: () => listeners.get("storage")()};
}

test("recovered draft buttons edit and cancel with original-value checks", () => {
  const draftKey = key("edit");
  const original = JSON.stringify({...limit, date: "2026-12-01"}, null, 2);
  const store = storage({[draftKey]: original, [key("invalid")]: "{비공개", other: "keep"});
  const {el} = dashboardFixture(() => store);
  const row = () => el("draft-list").children.find(item => item.className === "draft-row");
  assert.match(el("home-drafts").textContent, /1건/);
  assert.match(el("home-draft-warning").textContent, /확인 필요 1건/);
  assert.match(row().children[0].textContent, /삼성전자/);
  assert.doesNotMatch(JSON.stringify(el("draft-list")), /비공개/);

  function previewEdit() {
    row().children[1].onclick();
    assert.equal(el("symbol").value, limit.code);
    assert.equal(el("schedule-date").value, "2026-12-01");
    el("quantity").value = "3";
    el("preview").onclick();
    assert.equal(el("confirm-draft").hidden, false);
  }
  previewEdit();
  const changed = original + "\n";
  store.setItem(draftKey, changed);
  el("confirm-draft").onclick();
  assert.equal(store.getItem(draftKey), changed);
  assert.match(el("feedback").textContent, /다른 창에서 변경/);
  previewEdit();
  el("confirm-draft").onclick();
  assert.equal(JSON.parse(store.getItem(draftKey)).qty, 3);

  const staleCancel = row().children[3].onclick;
  const updated = JSON.stringify({...limit, qty: 4});
  store.setItem(draftKey, updated);
  staleCancel();
  assert.equal(store.getItem(draftKey), updated);
  assert.match(el("feedback").textContent, /다른 창에서 변경/);
  row().children[3].onclick();
  assert.equal(store.getItem(draftKey), null);
  assert.equal(store.getItem(key("invalid")), "{비공개");
  assert.equal(store.getItem("other"), "keep");
  assert.match(el("home-drafts").textContent, /0건/);
  assert.match(el("draft-list").children[0].textContent, /확인 필요 1건/);
  assert.doesNotMatch(el("draft-list").textContent, /저장된 초안이 없습니다/);
});

test("dashboard distinguishes unavailable storage from an empty store", () => {
  let denied = false;
  const store = storage({[key("valid")]: JSON.stringify(market), [key("bad")]: "{"});
  const {el, refresh} = dashboardFixture(() => {
    if (denied) throw new Error("private storage error");
    return store;
  });
  assert.match(el("home-draft-warning").textContent, /확인 필요 1건/);
  assert.match(el("draft-list").children[1].children[0].textContent, /2024-02-29.*시장가/);
  denied = true;
  refresh();
  assert.match(el("draft-list").textContent, /저장소를 확인할 수 없습니다/);
  assert.deepEqual(el("draft-list").children, []);
  assert.equal(el("home-drafts").textContent, "예약 초안 조회 실패");
  assert.equal(el("home-draft-warning").textContent, "");
  denied = false;
  store.removeItem(key("valid"));
  store.removeItem(key("bad"));
  refresh();
  assert.match(el("draft-list").textContent, /저장된 초안이 없습니다/);
  assert.match(el("home-drafts").textContent, /0건/);
});
