"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const test = require("node:test");
const {runInNewContext} = require("node:vm");
const {LogViewError, parseLogText, describe} = require("./log-view.js");

test("parses probe submit and linkage lines without identifiers", () => {
  const text = [
    "not json line",
    JSON.stringify({
      mode: "PAPER",
      queries: [
        {api_id: "kt00018", complete: true, reason: "QUERY_COMPLETE_ONLY", pages: 1, observed_rows: 0},
      ],
    }),
    JSON.stringify({
      mode: "PAPER",
      order_submitted: true,
      acked: false,
      reason: "API_SUCCESS_UNCONFIRMED",
      broker_code: 20,
      broker_message: "모의투자 장종료 12345",
      symbol: "403870",
    }),
    JSON.stringify({
      mode: "PAPER",
      row_counts: {kt00007: 0, kt00009: 0},
      order_seen_in_multiple: false,
      fills_seen: false,
      reason: "LINKAGE_UNCONFIRMED",
    }),
  ].join("\n");
  const summary = parseLogText(text);
  assert.equal(summary.lines, 3);
  assert.equal(summary.probe.complete, true);
  assert.equal(summary.submit.submitted, true);
  assert.equal(summary.submit.acked, false);
  assert.equal(summary.submit.broker_code, 20);
  assert.match(summary.submit.broker_message, /<digits>/);
  assert.equal(summary.linkage.reason, "LINKAGE_UNCONFIRMED");
  assert.ok(!JSON.stringify(summary).includes("403870"));
  assert.ok(describe(summary).length > 0);
});

test("rejects empty text and non-json logs", () => {
  assert.throws(() => parseLogText(""), (error) => error instanceof LogViewError);
  assert.throws(() => parseLogText("hello\nworld"), (error) => error.code === "LOG_NO_JSON");
});

test("enforces the 1 MiB UTF-8 limit with and without Buffer", () => {
  const source = readFileSync(require.resolve("./log-view.js"), "utf8");
  const browser = {};
  assert.equal(runInNewContext("typeof Buffer", browser), "undefined");
  runInNewContext(source, browser, {filename: "log-view.js"});

  const maxBytes = 1024 * 1024;
  const jsonLine = '{"symbol":"403870"}\n';
  const paddingBytes = maxBytes - Buffer.byteLength(jsonLine, "utf8");
  for (const [name, character] of [
    ["ASCII", "a"],
    ["two-byte character", "é"],
    ["Hangul", "한"],
    ["supplementary character", "😀"],
    ["lone surrogate", "\uD800"],
  ]) {
    const width = Buffer.byteLength(character, "utf8");
    const atLimit = jsonLine + character.repeat(Math.floor(paddingBytes / width))
      + "a".repeat(paddingBytes % width);
    const overLimit = atLimit + "a";
    assert.equal(Buffer.byteLength(atLimit, "utf8"), maxBytes, name);
    assert.equal(Buffer.byteLength(overLimit, "utf8"), maxBytes + 1, name);

    const browserApi = browser.CherryPulseLogView;
    const summary = browserApi.parseLogText(atLimit);
    assert.equal(JSON.stringify(summary), '{"lines":1,"probe":null,"submit":null,"linkage":null}', name);
    assert.equal(browserApi.describe(summary), "JSON 1줄 읽음.", name);
    assert.equal(JSON.stringify(parseLogText(atLimit)), JSON.stringify(summary), name);
    assert.throws(() => browserApi.parseLogText(overLimit), {
      code: "LOG_TOO_LARGE",
      message: "LOG_TOO_LARGE",
    }, name);
    assert.throws(() => parseLogText(overLimit), {code: "LOG_TOO_LARGE"}, name);
  }
});
