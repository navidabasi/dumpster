import assert from "node:assert/strict";
import { test } from "node:test";
import { fromIso, GREGORIAN, isoDay, monthSpan, PERSIAN } from "../src/lib/dates.ts";

test("persian dates that anyone can look up", () => {
  for (const [iso, persian] of [
    ["2025-03-20", [1403, 11, 30]], // a leap year has 30 esfand
    ["2025-03-21", [1404, 0, 1]],
    ["2024-03-20", [1403, 0, 1]],
    ["1979-02-11", [1357, 10, 22]],
    ["2026-12-26", [1405, 9, 5]],
  ])
    assert.deepEqual(PERSIAN.split(fromIso(iso)), persian, iso);
});

test("every month starts on its first day and ends where the next one starts, from 1950 to 2100", () => {
  for (const [calendar, from, to] of [
    [PERSIAN, 1329, 1478],
    [GREGORIAN, 1950, 2100],
  ])
    for (let year = from; year <= to; year++)
      for (let month = 0; month < 12; month++) {
        const first = calendar.first(year, month);
        assert.deepEqual(calendar.split(first), [year, month, 1]);
        const next = calendar.first(year, month + 1);
        assert.deepEqual(calendar.split(next), month === 11 ? [year + 1, 0, 1] : [year, month + 1, 1]);
        const last = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);
        assert.deepEqual(calendar.split(last).slice(0, 2), [year, month]);
        assert.deepEqual(monthSpan(calendar, year, month), [isoDay(first), isoDay(next)]);
      }
  assert.deepEqual(PERSIAN.split(PERSIAN.first(1405, -1)), [1404, 11, 1]);
});
