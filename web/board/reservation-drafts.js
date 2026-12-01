"use strict";
(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CherryReservationDrafts = api;
})(globalThis, () => {
  const prefix = "cherryplus.reservation.v1.";
  const positive = value => Number.isSafeInteger(value) && value > 0;
  function valid(row) {
    if (!row || typeof row !== "object" || Array.isArray(row)) return false;
    if (typeof row.name !== "string" || !row.name.trim() || typeof row.code !== "string" || !/^\d{6}$/.test(row.code)) return false;
    if (!["매수", "매도"].includes(row.side) || !positive(row.qty)) return false;
    if (row.type === "시장가" ? row.price !== null : row.type !== "지정가" || !positive(row.price)) return false;
    if (typeof row.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || row.date.startsWith("0000")) return false;
    const date = new Date(row.date + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== row.date) return false;
    return typeof row.time === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time);
  }
  // Storage failures invalidate the whole snapshot; invalid rows only affect their own entries.
  function read(storage) {
    const rows = [];
    let invalid = 0;
    try {
      for (const key of Object.keys(storage).filter(key => key.startsWith(prefix)).sort()) {
        const original = storage.getItem(key);
        try {
          const row = JSON.parse(original);
          if (valid(row)) rows.push({key, original, row});
          else invalid++;
        } catch { invalid++; }
      }
      return {ok: true, rows, invalid};
    } catch { return {ok: false, rows: [], invalid: null}; }
  }
  return {prefix, valid, read};
});
