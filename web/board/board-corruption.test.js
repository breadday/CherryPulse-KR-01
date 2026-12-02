"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const {runInNewContext} = require("node:vm");
const CherryPulseBoardBackup = require("./board-backup.js");
const CherryPulseDraftImport = require("./draft-import.js");

const STORAGE_KEY = "cherrypulse-board-draft-v1";
const source = readFileSync(join(__dirname, "board.js"), "utf8");
const backup = {
  format: "cherrypulse-board-draft",
  schemaVersion: 1,
  symbols: [{code: "005930", name: "삼성전자", patternId: "stop", buyPatternId: "buy"}],
  patterns: [
    {id: "stop", name: "손절", kind: "PRICE_AT_OR_BELOW", threshold: "9800"},
    {id: "buy", name: "매수", kind: "BUY_PRICE_AT_OR_BELOW", threshold: "10000"},
  ],
};

class Element {
  constructor(tagName = "div") {
    this.tagName = tagName;
    this.children = [];
    this.listeners = new Map();
    this.inputValue = "";
    this.selectedOption = null;
  }

  get options() { return this.children.filter((child) => child.tagName === "option"); }
  set value(value) {
    const text = String(value);
    if (this.tagName === "select") {
      this.selectedOption = this.options.find((option) => option.value === text) ?? null;
    } else {
      this.inputValue = text;
    }
  }
  get value() { return this.tagName === "select" ? this.selectedOption?.value ?? "" : this.inputValue; }
  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? ""; }
  append(...children) {
    const hadOptions = this.tagName === "select" && this.options.length > 0;
    this.children.push(...children);
    if (this.tagName === "select" && !hadOptions) {
      this.selectedOption = this.options.find((option) => !option.disabled) ?? null;
    }
  }
  replaceChildren(...children) {
    this.children = [];
    this.selectedOption = null;
    this.append(...children);
  }
  setAttribute() {}
  reset() {}

  addEventListener(type, listener) {
    assert.equal(this.listeners.has(type), false);
    this.listeners.set(type, listener);
  }

  dispatch(type) {
    return this.listeners.get(type)?.({target: this, currentTarget: this, preventDefault() {}});
  }
  dispatchEvent(event) { return this.dispatch(event.type); }
}

function descendants(element) {
  return element.children.flatMap((child) => [child, ...descendants(child)]);
}

function selectWithOptions(values) {
  const select = new Element("select");
  for (const value of values) {
    const option = new Element("option");
    option.value = value;
    select.append(option);
  }
  return select;
}

function openBoard(original, failReads = false, cloud) {
  let raw = original;
  let failWrites = false;
  const writes = [];
  const roots = new Map([
    ["buy-symbol", selectWithOptions([""])],
    ["pattern-kind", selectWithOptions(["PRICE_AT_OR_BELOW", "AVERAGE_COST_DROP"])],
    ["pattern-order-type", selectWithOptions(["", "MARKET", "LIMIT"])],
  ]);
  function get(id) {
    for (const root of roots.values()) {
      const child = descendants(root).find((element) => element.id === id);
      if (child) return child;
    }
    if (!roots.has(id)) roots.set(id, new Element());
    return roots.get(id);
  }

  runInNewContext(source, {
    document: {getElementById: get, createElement: (tagName) => new Element(tagName)},
    localStorage: {
      getItem(key) {
        assert.equal(key, STORAGE_KEY);
        if (failReads) throw new Error("STORAGE_READ_FAILED");
        return raw;
      },
      setItem(key, value) {
        assert.equal(key, STORAGE_KEY);
        if (failWrites) throw new Error("STORAGE_WRITE_FAILED");
        writes.push(value);
        raw = value;
      },
      removeItem() { assert.fail("draft must not be removed"); },
      clear() { assert.fail("storage must not be cleared"); },
    },
    ...(cloud ? {CherryPulseCloud: {createClient: () => cloud}} : {}),
    fetch() { assert.fail("network must not be used"); },
    Event: class { constructor(type) { this.type = type; } },
    CherryPulseBoardBackup,
    CherryPulseDraftImport,
    URL,
    Blob: class { constructor() { assert.fail("recovery must not generate a full backup"); } },
  }, {filename: "board.js"});

  return {
    get,
    writes,
    raw: () => raw,
    allowReads() { failReads = false; },
    failWrites(value) { failWrites = value; },
    replaceExternally(value) { raw = value; },
    addSymbol() {
      get("symbol-input").value = "111111";
      get("symbol-name").value = "새 종목";
      get("symbol-form").dispatch("submit");
    },
    validateBackup(text = JSON.stringify(backup)) {
      get("board-backup-file").files = [{size: Buffer.byteLength(text), async text() { return text; }}];
      get("board-backup-file").dispatch("change");
      return get("restore-board-backup-form").dispatch("submit");
    },
    confirmRestore() { get("confirm-board-restore").dispatch("click"); },
  };
}

function assertPreserved(board, raw) {
  assert.equal(board.raw(), raw);
  assert.deepEqual(board.writes, []);
}

function assertFullBackupBlocked(board) {
  board.get("export-board-backup").dispatch("click");
  assert.match(board.get("notice").textContent, /전체 보드 백업으로 내보낼 수 없습니다.*저장을 중지/);
}

for (const [label, raw] of [
  ["null symbol", '{"symbols":[null],"patterns":[]}'],
  ["null pattern", '{"symbols":[],"patterns":[null]}'],
  ["invalid JSON", '{"private-fixture"'],
  ["empty string", ""],
  ["JSON null", "null"],
  ["array root", "[]"],
  ["primitive root", "42"],
  ["missing collection", '{"symbols":[]}'],
  ["non-array collection", '{"symbols":[],"patterns":{}}'],
]) {
  test(`${label}: renders in recovery and preserves the stored text`, () => {
    const board = openBoard(raw);
    assert.match(board.get("notice").textContent, /저장을 중지.*백업/);
    assert.doesNotMatch(board.get("notice").textContent, /private-fixture/);
    assert.match(board.get("overview-next").textContent, /복구 필요/);
    assertPreserved(board, raw);
    assertFullBackupBlocked(board);
    board.addSymbol();
    assertPreserved(board, raw);
  });
}

test("mixed collections keep record order and bindings while excluding malformed fields", () => {
  const raw = ` ${JSON.stringify({
    symbols: [null, backup.symbols[0], "private-fixture", [], {code: {toString: null}},
      {code: "000660", name: "두 번째"}, false, {code: "000001", note: {toString: null}}],
    patterns: [[], {...backup.patterns[0], threshold: 9800}, 7,
      {...backup.patterns[0], id: "bad-threshold", threshold: {toString: null}},
      backup.patterns[1], null, {...backup.patterns[1], id: {toString: null}}],
  })}\n`;
  const board = openBoard(raw);
  const codes = descendants(board.get("symbol-list"))
    .filter((item) => item.className === "symbol-code").map((item) => item.textContent);
  assert.deepEqual(codes, ["005930", "000660"]);
  assert.deepEqual(board.get("buy-symbol").children.map((option) => option.value), ["", "005930", "000660"]);
  assert.deepEqual(board.get("pattern-list").children.map((card) => card.children[0].textContent), ["손절 · v1", "매수 · v1"]);
  assert.equal(board.get("overview-linked").textContent, "1");
  assert.equal(board.get("buy-link-005930").value, "buy");
  assert.doesNotMatch(board.get("notice").textContent, /private-fixture|toString/);
  assertPreserved(board, raw);
  assertFullBackupBlocked(board);

  const select = board.get("stop-link-005930");
  assert.equal(select.value, "stop");
  select.value = "";
  select.dispatch("change");
  assert.equal(select.value, "stop");
  descendants(board.get("symbol-list")).find((item) => item.className === "archive-button").dispatch("click");
  descendants(board.get("pattern-list")).find((item) => item.className === "pattern-toggle").dispatch("click");
  board.addSymbol();
  assertPreserved(board, raw);
  assert.match(board.get("notice").textContent, /저장을 중지/);
});

test("initial read failure blocks writes even after reads resume until explicit restore", async () => {
  const raw = ' {"symbols":[],"patterns":[]} ';
  const board = openBoard(raw, true);
  assert.match(board.get("notice").textContent, /저장소를 읽을 수 없어/);
  assert.doesNotMatch(board.get("notice").textContent, /STORAGE_READ_FAILED/);
  assertFullBackupBlocked(board);
  await board.validateBackup();
  assert.equal(board.get("restore-confirmation").hidden, true);
  board.confirmRestore();
  board.allowReads();
  board.addSymbol();
  assertPreserved(board, raw);
  await board.validateBackup();
  assert.equal(board.get("restore-confirmation").hidden, false);
  board.confirmRestore();
  assert.deepEqual(JSON.parse(board.raw()), backup);
  board.addSymbol();
  assert.equal(JSON.parse(board.raw()).symbols.length, 2);
});

test("invalid backup, cancellation and failed writes keep the raw draft and recovery guard", async () => {
  const raw = ' {"symbols":[null],"patterns":[]}\n';
  const board = openBoard(raw);
  board.confirmRestore();
  await board.validateBackup("{}");
  assert.equal(board.get("restore-confirmation").hidden, true);
  board.confirmRestore();
  assertPreserved(board, raw);

  await board.validateBackup();
  assert.equal(board.get("restore-confirmation").hidden, false);
  board.get("cancel-board-restore").dispatch("click");
  board.confirmRestore();
  assertPreserved(board, raw);

  await board.validateBackup();
  board.failWrites(true);
  board.confirmRestore();
  assert.match(board.get("notice").textContent, /저장에 실패/);
  board.failWrites(false);
  board.addSymbol();
  assertPreserved(board, raw);
  board.confirmRestore();
  assert.deepEqual(JSON.parse(board.raw()), backup);
  assert.match(board.get("notice").textContent, /복원했습니다/);
  board.addSymbol();
  assert.equal(board.writes.length, 2);
  assert.deepEqual(JSON.parse(board.raw()).symbols[0], backup.symbols[0]);
});

test("restore confirmation refuses even a whitespace-only change in another tab", async () => {
  const raw = '{"symbols":[],"patterns":[null]}';
  const board = openBoard(raw);
  await board.validateBackup();
  board.replaceExternally(`${raw}\n`);
  board.confirmRestore();
  assertPreserved(board, `${raw}\n`);
  assert.equal(board.get("restore-confirmation").hidden, true);
  assert.match(board.get("notice").textContent, /다시 검사/);
});

test("ordinary writes work for valid padded drafts with numeric legacy thresholds and missing drafts", () => {
  const legacy = {...backup, patterns: [{...backup.patterns[0], threshold: 9800}, backup.patterns[1]]};
  for (const raw of [null, ` ${JSON.stringify(legacy)}\n`]) {
    const board = openBoard(raw);
    assert.equal(board.get("notice").textContent, "");
    assertPreserved(board, raw);
    board.addSymbol();
    assert.equal(board.writes.length, 1);
    const saved = JSON.parse(board.raw());
    assert.equal(saved.symbols.at(-1).code, "111111");
    if (raw !== null) {
      assert.deepEqual(saved.symbols[0], legacy.symbols[0]);
      assert.deepEqual(saved.patterns, legacy.patterns);
    }
  }
});

function findClass(board, rootId, className) {
  const element = descendants(board.get(rootId)).find((item) => item.className === className);
  assert.ok(element, className);
  return element;
}

function submitVersion(board, id) {
  const form = descendants(board.get("pattern-list")).find((item) =>
    item.tagName === "form" && item.children.some((field) => field.id === `version-kind-${id}`));
  assert.ok(form, `version form for ${id}`);
  form.dispatch("submit");
}

test("select assignment clears a missing option without changing input assignment", () => {
  const select = selectWithOptions(["first", "second"]);
  assert.equal(select.value, "first");
  select.value = "second";
  assert.equal(select.value, "second");
  select.value = "unknown";
  assert.equal(select.value, "");
  const input = new Element("input");
  input.value = "unknown";
  assert.equal(input.value, "unknown");
});

test("buy versions keep the buy kind, fixed LIMIT contract and existing linkage across reload", () => {
  const raw = JSON.stringify(backup);
  const board = openBoard(raw);
  const kind = board.get("version-kind-buy");
  const order = board.get("version-order-type-buy");
  assert.deepEqual(kind.options.map((option) => option.value), ["BUY_PRICE_AT_OR_BELOW"]);
  assert.deepEqual(order.options.map((option) => option.value), ["LIMIT"]);
  assert.equal(kind.value, "BUY_PRICE_AT_OR_BELOW");
  assert.equal(order.value, "LIMIT");
  board.get("version-threshold-buy").value = "100001";
  submitVersion(board, "buy");
  assert.match(board.get("notice").textContent, /10만원/);
  assertPreserved(board, raw);
  board.get("version-threshold-buy").value = "9000";
  order.value = "MARKET";
  submitVersion(board, "buy");
  assertPreserved(board, raw);
  order.value = "LIMIT";
  submitVersion(board, "buy");
  assert.equal(board.writes.length, 1);
  const saved = JSON.parse(board.raw());
  const revision = saved.patterns.at(-1);
  assert.deepEqual(revision, {
    id: revision.id, patternId: "buy", version: 2, active: true,
    name: "매수", kind: "BUY_PRICE_AT_OR_BELOW", threshold: "9000", orderType: "LIMIT",
  });
  assert.deepEqual(saved.patterns.slice(0, -1), backup.patterns);
  const reloaded = openBoard(board.raw());
  assert.equal(reloaded.get("notice").textContent, "");
  assert.equal(reloaded.get("buy-link-005930").value, "buy");
  assert.ok(reloaded.get("buy-link-005930").options.some((option) => option.value === revision.id));
  assert.ok(reloaded.get("stop-link-005930").options.every((option) => option.value !== revision.id));
  reloaded.addSymbol();
  assert.equal(reloaded.writes.length, 1);
});

for (const [kind, threshold, orderType] of [
  ["PRICE_AT_OR_BELOW", "9700", "MARKET"],
  ["AVERAGE_COST_DROP", "0.03", "LIMIT"],
]) {
  test(`${kind}: stop version keeps its kind and order type across reload`, () => {
    const stop = {...backup.patterns[0], kind, threshold, orderType};
    const board = openBoard(JSON.stringify({...backup, patterns: [stop, backup.patterns[1]]}));
    assert.equal(board.get("version-kind-stop").value, kind);
    assert.equal(board.get("version-order-type-stop").value, orderType);
    submitVersion(board, "stop");
    assert.equal(board.writes.length, 1);
    const saved = JSON.parse(board.raw());
    const revision = saved.patterns.at(-1);
    assert.deepEqual(revision, {
      id: revision.id, patternId: "stop", version: 2, active: true,
      name: "손절", kind, threshold, orderType,
    });
    assert.deepEqual(saved.patterns[0], stop);
    const reloaded = openBoard(board.raw());
    assert.equal(reloaded.get("notice").textContent, "");
    assert.equal(reloaded.get("stop-link-005930").value, "stop");
    assert.equal(reloaded.get(`version-kind-${revision.id}`).value, kind);
    assert.equal(reloaded.get(`version-order-type-${revision.id}`).value, orderType);
    reloaded.addSymbol();
    assert.equal(reloaded.writes.length, 1);
  });
}

test("forced pattern submissions reject empty, unsupported and cross-family kinds", () => {
  const raw = ` ${JSON.stringify(backup)}\n`;
  const board = openBoard(raw);
  board.get("pattern-name").value = "신규 손절";
  board.get("pattern-threshold").value = "9000";
  board.get("pattern-order-type").value = "MARKET";
  board.get("version-order-type-stop").value = "MARKET";
  for (const [select, submit, wrongKind] of [
    [board.get("pattern-kind"), () => board.get("pattern-form").dispatch("submit"), "BUY_PRICE_AT_OR_BELOW"],
    [board.get("version-kind-stop"), () => submitVersion(board, "stop"), "BUY_PRICE_AT_OR_BELOW"],
    [board.get("version-kind-buy"), () => submitVersion(board, "buy"), "PRICE_AT_OR_BELOW"],
  ]) {
    select.value = "";
    submit();
    assert.match(board.get("notice").textContent, /발동 기준/);
    assertPreserved(board, raw);
    for (const value of ["UNSUPPORTED", wrongKind]) {
      const option = new Element("option");
      option.value = value;
      select.append(option);
      select.value = value;
      assert.equal(select.value, value);
      submit();
      assert.match(board.get("notice").textContent, /발동 기준/);
      assertPreserved(board, raw);
    }
  }
});

const stop = {...backup.patterns[0], orderType: "MARKET"};
const duplicateSymbol = {code: "222222", name: "중복 종목"};
const duplicatePattern = {...stop, id: "duplicate", name: "중복 패턴"};
const firstUnique = {...backup.symbols[0], patternId: "duplicate"};
const secondUnique = {code: "000660", name: "두 번째 고유 종목", patternId: "stop"};

for (const [label, symbols, patterns, expectedCodes, expectedBuyIds] of [
  ["duplicate symbol codes", [duplicateSymbol, {...duplicateSymbol, archived: true}], [stop], [], []],
  ["duplicate pattern IDs", [firstUnique], [duplicatePattern, {...backup.patterns[1], id: "duplicate"}, stop], ["005930"], []],
  ["mixed unique and duplicate records", [firstUnique, duplicateSymbol, secondUnique, {...duplicateSymbol}],
    [backup.patterns[1], duplicatePattern, stop, {...duplicatePattern, name: "다른 중복"}],
    ["005930", "000660"], ["buy"]],
]) {
  test(`${label}: cards and events preserve the raw draft until explicit recovery`, async () => {
    const raw = ` \n${JSON.stringify({symbols, patterns}, null, 2)}\n`;
    const cloudWrites = [];
    const cloud = {
      signedIn: () => true,
      save: async () => { cloudWrites.push("save"); },
      retry: async () => { cloudWrites.push("retry"); },
      load: async () => ({revision: 3, snapshot: backup}),
      acceptLoaded: () => { cloudWrites.push("acceptLoaded"); },
    };
    const board = openBoard(raw, false, cloud);
    assert.match(board.get("notice").textContent, /저장을 중지/);
    assert.match(board.get("overview-next").textContent, /복구 필요/);
    assert.deepEqual(descendants(board.get("symbol-list")).filter((item) => item.className === "symbol-code")
      .map((item) => item.textContent), expectedCodes);
    assert.deepEqual(board.get("buy-symbol").options.map((option) => option.value), ["", ...expectedCodes]);
    const titles = descendants(board.get("pattern-list")).filter((item) => item.className === "pattern-title");
    assert.deepEqual(titles.map((item) => item.textContent), expectedBuyIds.length ? ["매수 · v1", "손절 · v1"] : ["손절 · v1"]);
    assertFullBackupBlocked(board);
    assertPreserved(board, raw);

    board.get("archived-filter").dispatch("click");
    assert.equal(descendants(board.get("symbol-list")).some((item) => item.className === "symbol-code"), false);
    board.get("active-filter").dispatch("click");
    if (expectedCodes.length) {
      const code = expectedCodes[0];
      const stopLink = board.get(`stop-link-${code}`);
      const buyLink = board.get(`buy-link-${code}`);
      assert.deepEqual(stopLink.options.map((option) => option.value), ["", "stop"]);
      assert.deepEqual(buyLink.options.map((option) => option.value), ["", ...expectedBuyIds]);
      assert.equal(stopLink.value, "");
      assert.equal(buyLink.value, expectedBuyIds[0] ?? "");
      stopLink.value = "stop";
      stopLink.dispatch("change");
      assert.equal(stopLink.value, "");
      buyLink.value = "";
      buyLink.dispatch("change");
      assert.equal(buyLink.value, expectedBuyIds[0] ?? "");
      board.get(`edit-name-${code}`).value = "수정 시도";
      findClass(board, "symbol-list", "stack-form symbol-edit-form").dispatch("submit");
      findClass(board, "symbol-list", "archive-button").dispatch("click");
    }
    findClass(board, "pattern-list", "pattern-toggle").dispatch("click");
    submitVersion(board, "stop");
    board.addSymbol();
    const importText = '[{"code":"333333","name":"가져올 종목"}]';
    board.get("symbol-import-file").files = [{name: "watch.json", size: Buffer.byteLength(importText), async text() { return importText; }}];
    await board.get("bulk-import-form").dispatch("submit");
    assertPreserved(board, raw);
    await board.get("cloud-save").dispatch("click");
    assert.match(board.get("cloud-status").textContent, /저장을 중지/);
    await board.get("cloud-retry").dispatch("click");
    assert.match(board.get("cloud-status").textContent, /저장을 중지/);
    await board.get("cloud-load").dispatch("click");
    assert.equal(board.get("cloud-load-confirmation").hidden, false);
    await board.get("cloud-confirm-load").dispatch("click");
    assert.equal(board.get("cloud-load-confirmation").hidden, true);
    assert.match(board.get("cloud-status").textContent, /저장을 중지/);
    assert.deepEqual(cloudWrites, []);
    assertPreserved(board, raw);

    await board.validateBackup();
    assert.equal(board.get("restore-confirmation").hidden, false);
    assertPreserved(board, raw);
    board.confirmRestore();
    assert.deepEqual(JSON.parse(board.raw()), backup);
    board.addSymbol();
    assert.equal(board.writes.length, 2);
    assert.equal(JSON.parse(board.raw()).symbols.at(-1).code, "111111");
  });
}


test("same-name buy versions show version numbers and only the selected version toggles across reload", () => {
  const board = openBoard(JSON.stringify(backup));
  submitVersion(board, "buy");
  const saved = JSON.parse(board.raw());
  const revision = saved.patterns.at(-1);
  assert.equal(revision.name, "매수");
  assert.equal(revision.threshold, "10000");
  const cards = () => board.get("buy-pattern-list").children;
  const title = (card) => card.children.find((child) => child.className === "pattern-title").textContent;
  const toggle = (card) => card.children.find((child) => child.className === "pattern-toggle");
  assert.match(title(cards()[0]), /v1/);
  assert.match(title(cards()[1]), /v2/);
  toggle(cards()[1]).dispatch("click");
  let current = JSON.parse(board.raw());
  assert.notEqual(current.patterns.find((p) => p.id === "buy").active, false);
  assert.equal(current.patterns.find((p) => p.id === revision.id).active, false);
  assert.deepEqual(current.symbols, saved.symbols);
  assert.match(title(cards()[1]), /v2.*비활성/);
  toggle(cards()[1]).dispatch("click");
  toggle(cards()[0]).dispatch("click");
  current = JSON.parse(board.raw());
  assert.equal(current.patterns.find((p) => p.id === "buy").active, false);
  assert.equal(current.patterns.find((p) => p.id === revision.id).active, true);
  assert.deepEqual(current.symbols, saved.symbols);
  const reloaded = openBoard(board.raw());
  assert.equal(reloaded.get("notice").textContent, "");
  const reloadedCards = reloaded.get("buy-pattern-list").children;
  assert.match(title(reloadedCards[0]), /v1.*비활성/);
  assert.match(title(reloadedCards[1]), /v2/);
  assert.doesNotMatch(title(reloadedCards[1]), /비활성/);
  toggle(reloadedCards[0]).dispatch("click");
  assert.equal(JSON.parse(reloaded.raw()).patterns.find((p) => p.id === "buy").active, true);
  assert.equal(JSON.parse(reloaded.raw()).patterns.find((p) => p.id === revision.id).active, true);
});
