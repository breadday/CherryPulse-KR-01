"use strict";
(function expose(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CherryReservationDrafts = api;
})(globalThis, () => {
  const prefix = "cherryplus.reservation.v1.";
  const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

  function validDate(value) {
    if (typeof value !== "string" || value.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  function validRow(row) {
    return row !== null && typeof row === "object" && !Array.isArray(row)
      && typeof row.name === "string" && row.name.trim() !== ""
      && typeof row.code === "string" && row.code.length === 6 && /^\d{6}$/.test(row.code)
      && (row.side === "매수" || row.side === "매도")
      && positiveInteger(row.qty)
      && validDate(row.date)
      && typeof row.time === "string" && row.time.length === 5 && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.time)
      && ((row.type === "지정가" && positiveInteger(row.price)) || (row.type === "시장가" && row.price === null));
  }

  function read(getStorage) {
    const entries = [];
    let invalidCount = 0;
    try {
      const storage = getStorage();
      const keys = Object.keys(storage).filter(key => key.startsWith(prefix)).sort();
      for (const key of keys) {
        const original = storage.getItem(key);
        // A key removed after enumeration no longer has a draft to validate.
        if (original === null) continue;
        let row;
        try {
          row = JSON.parse(original);
        } catch {
          invalidCount++;
          continue;
        }
        if (validRow(row)) entries.push({key, original, row});
        else invalidCount++;
      }
    } catch {
      return {ok: false};
    }
    return {ok: true, entries, invalidCount};
  }

  return {prefix, read};
});
