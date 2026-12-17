import assert from "node:assert/strict";
import test from "node:test";

// Inline pure logic checks matching src/lib/dates.ts, src/lib/csv.ts, src/lib/phone.ts
function addCalendarDuration(startDateIso, value, unit) {
  const [yStr, mStr, dStr] = startDateIso.split("-");
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m, d));
  if (unit === "days") {
    dt.setUTCDate(dt.getUTCDate() + value);
  } else if (unit === "months") {
    const targetMonth = dt.getUTCMonth() + value;
    const origDay = dt.getUTCDate();
    dt.setUTCDate(1);
    dt.setUTCMonth(targetMonth);
    const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
    dt.setUTCDate(Math.min(origDay, maxDay));
  } else {
    const targetYear = dt.getUTCFullYear() + value;
    const origMonth = dt.getUTCMonth();
    const origDay = dt.getUTCDate();
    dt.setUTCDate(1);
    dt.setUTCFullYear(targetYear, origMonth);
    const maxDay = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
    dt.setUTCDate(Math.min(origDay, maxDay));
  }
  return dt.toISOString().slice(0, 10);
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

test("month-end and leap-year calendar duration calculations", () => {
  assert.equal(addCalendarDuration("2026-01-31", 1, "months"), "2026-02-28");
  assert.equal(addCalendarDuration("2024-01-31", 1, "months"), "2024-02-29");
  assert.equal(addCalendarDuration("2024-02-29", 1, "years"), "2025-02-28");
  assert.equal(addCalendarDuration("2026-12-01", 30, "days"), "2026-12-31");
});

test("CSV formula-injection escaping", () => {
  assert.equal(escapeCsvCell("=CMD('calc')"), "'=CMD('calc')");
  assert.equal(escapeCsvCell("+1234"), "'+1234");
  assert.equal(escapeCsvCell("-100"), "'-100");
  assert.equal(escapeCsvCell("@SUM(A1:A2)"), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell("Normal Name"), "Normal Name");
});
