"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {previewBuy, previewSymbol, MAX_PRICE} = require("./buy-preview.js");

const buy = {id: "buy", name: "매수", kind: "BUY_PRICE_AT_OR_BELOW", threshold: "50000", orderType: "LIMIT"};
const fixed = {id: "fixed", kind: "PRICE_AT_OR_BELOW", threshold: "100.5"};
const ratio = {id: "ratio", kind: "AVERAGE_COST_DROP", threshold: "3e-2"};
const linkedBuy = {buyPatternId: "buy"};
const matched = "조건 충족 (입력값 기준)";
const unmatched = "조건 미충족 (입력값 기준)";
const invalidBuy = {ok: false, code: "PRICE_INVALID", hits: []};
const invalidSymbol = {ok: false, message: "입력 가격은 0보다 큰 십진수로 입력하세요."};
const coercible = [null, undefined, true, false, [16], [], new Number(16), {
  valueOf() { throw new Error("Unexpected numeric coercion"); },
  toString() { throw new Error("Unexpected string coercion"); },
}];

function assertInvalidPrice(value) {
  assert.deepEqual(previewBuy([buy], value), invalidBuy);
  assert.deepEqual(previewSymbol(linkedBuy, [buy], value, ""), invalidSymbol);
}

test("both previews reject the original hexadecimal mismatch", () => {
  assertInvalidPrice("0x10");
  assert.deepEqual(previewBuy([buy], "16").hits, [buy.name]);
  assert.equal(previewSymbol(linkedBuy, [buy], "16", "").buy, matched);
});

test("both previews accept decimal and scientific notation at inclusive boundaries", () => {
  for (const [threshold, price, above] of [
    ["5e4", " 50000. ", 50001],
    [50000, "5e+4", "5.0001e4"],
    [".5", "  .5  ", 0.51],
    ["5E-1", 0.5, "0.51"],
  ]) {
    const patterns = [{...buy, threshold}];
    assert.deepEqual(previewBuy(patterns, price), {ok: true, code: "PREVIEW_ONLY", hits: [buy.name]});
    assert.equal(previewSymbol(linkedBuy, patterns, price, "").buy, matched);
    assert.deepEqual(previewBuy(patterns, above), {ok: true, code: "PREVIEW_ONLY", hits: []});
    assert.equal(previewSymbol(linkedBuy, patterns, above, "").buy, unmatched);
  }
});

test("both previews reject nondecimal and nonpositive or nonfinite prices", () => {
  for (const price of ["", " \t", "0", 0, "-1", -1, "NaN", NaN, "Infinity", Infinity,
    "0b10", "0o10", "1e309", "1e-400"]) {
    assertInvalidPrice(price);
  }
});

test("both previews reject prices that require type coercion", () => {
  for (const price of coercible) assertInvalidPrice(price);
});

test("invalid thresholds and damaged entries leave valid patterns evaluable", () => {
  const symbol = {...linkedBuy, patternId: "fixed"};
  for (const threshold of ["0x10", "0b10", "0o10", "", " ", 0, -1, NaN, Infinity, ...coercible]) {
    const badBuy = {...buy, id: "bad-buy", name: "잘못된 매수", threshold};
    const badStop = {...fixed, id: "bad-stop", threshold};
    const patterns = [null, undefined, "broken", 5, false, [], badBuy, badStop, buy, fixed];
    assert.deepEqual(previewBuy(patterns, 1).hits, [buy.name]);
    const valid = previewSymbol(symbol, patterns, 1, "");
    assert.equal(valid.buy, matched);
    assert.equal(valid.stop, matched);
    const invalid = previewSymbol({buyPatternId: "bad-buy", patternId: "bad-stop"}, patterns, 1, "");
    assert.equal(invalid.buy, "기준값 오류");
    assert.equal(invalid.stop, "기준값 오류");
  }
});

test("inactive linked patterns are excluded from evaluation", () => {
  const patterns = [{...buy, active: false}, {...fixed, active: false}];
  assert.deepEqual(previewBuy(patterns, 1).hits, []);
  const result = previewSymbol({...linkedBuy, patternId: "fixed"}, patterns, 1, "");
  assert.equal(result.buy, "비활성 패턴 · 평가 제외");
  assert.equal(result.stop, "비활성 패턴 · 평가 제외");
});

test("buy target cap is inclusive and independent of current-price validity", () => {
  assert.equal(MAX_PRICE, 100000);
  const capped = [{...buy, threshold: "1e5"}];
  const overCap = [{...buy, threshold: 100001}];
  assert.deepEqual(previewBuy(capped, MAX_PRICE).hits, [buy.name]);
  assert.equal(previewSymbol(linkedBuy, capped, MAX_PRICE, "").buy, matched);
  assert.deepEqual(previewBuy(capped, MAX_PRICE + 1), {ok: true, code: "PREVIEW_ONLY", hits: []});
  assert.equal(previewSymbol(linkedBuy, capped, MAX_PRICE + 1, "").buy, unmatched);
  assert.deepEqual(previewBuy(overCap, MAX_PRICE).hits, []);
  assert.equal(previewSymbol(linkedBuy, overCap, MAX_PRICE, "").buy, "매수 규칙 오류");
});

test("aggregate hits include MARKET and omitted order types while linked buys require LIMIT", () => {
  const market = [{...buy, orderType: "MARKET"}];
  const legacy = [{id: buy.id, name: buy.name, kind: buy.kind, threshold: buy.threshold}];
  for (const patterns of [market, legacy]) {
    assert.deepEqual(previewBuy(patterns, 16), {ok: true, code: "PREVIEW_ONLY", hits: [buy.name]});
    assert.equal(previewSymbol(linkedBuy, patterns, 16, "").buy, "매수 규칙 오류");
  }
  assert.equal(previewSymbol(linkedBuy, [buy], 16, "").buy, matched);
});

test("symbol preview reports missing and wrong-kind links", () => {
  const patterns = [null, "broken", buy, fixed];
  const unlinked = previewSymbol({}, patterns, 10, "");
  assert.equal(unlinked.buy, "미연결");
  assert.equal(unlinked.stop, "미연결");
  const missing = previewSymbol({buyPatternId: "missing", patternId: "missing"}, patterns, 10, "");
  assert.equal(missing.buy, "연결 오류");
  assert.equal(missing.stop, "연결 오류");
  const swapped = previewSymbol({buyPatternId: "fixed", patternId: "buy"}, patterns, 10, "");
  assert.equal(swapped.buy, "연결 오류");
  assert.equal(swapped.stop, "연결 오류");
});

test("fixed stop includes its decimal threshold", () => {
  const symbol = {patternId: "fixed"};
  assert.equal(previewSymbol(symbol, [fixed], 100.5, "").stop, matched);
  assert.equal(previewSymbol(symbol, [fixed], "100.51", "").stop, unmatched);
});

test("ratio stop requires a valid average and a threshold strictly between zero and one", () => {
  const symbol = {patternId: "ratio"};
  assert.equal(previewSymbol(symbol, [ratio], "48500", "5e4").stop, matched);
  assert.equal(previewSymbol(symbol, [ratio], "48501", 50000).stop, unmatched);
  for (const average of ["", "0x10", "0b10", "0o10", 0, Infinity, ...coercible]) {
    assert.equal(previewSymbol(symbol, [ratio], 10, average).stop, "평균 매수가 입력 필요");
  }
  for (const threshold of [0, "-0.01", "1", 1.01, ".0", [0.03]]) {
    assert.equal(previewSymbol(symbol, [{...ratio, threshold}], 10, 50000).stop, "기준값 오류");
  }
});
