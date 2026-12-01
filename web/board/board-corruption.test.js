"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const {runInNewContext} = require("node:vm");
const CherryPulseBoardBackup = require("./board-backup.js");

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
  constructor() {
    this.children = [];
    this.listeners = new Map();
    this.value = "";
  }

  set textContent(value) { this.text = String(value); }
  get textContent() { return this.text ?? ""; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute() {}
  reset() {}

  addEventListener(type, listener) {
    assert.equal(this.listeners.has(type), false);
    this.listeners.set(type, listener);
  }

  dispatch(type) {
    return this.listeners.get(type)?.({target: this, currentTarget: this, preventDefault() {}});
  }
}

function descendants(element) {
  return element.children.flatMap((child) => [child, ...descendants(child)]);
}

function openBoard(original, failReads = false) {
  let raw = original;
  let failWrites = false;
  const writes = [];
  const roots = new Map();
  function get(id) {
    for (const root of roots.values()) {
      const child = descendants(root).find((element) => element.id === id);
      if (child) return child;
    }
    if (!roots.has(id)) roots.set(id, new Element());
    return roots.get(id);
  }

  runInNewContext(source, {
    document: {getElementById: get, createElement: () => new Element()},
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
    CherryPulseBoardBackup,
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
