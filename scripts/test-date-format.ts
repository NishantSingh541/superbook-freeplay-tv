/**
 * A6 tests for src/helpers/DateFormat.ts. Run with `yarn test:dates`
 * (Node 22.6+, which can run TypeScript with --experimental-strip-types).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error -- Node type-stripping needs the .ts extension; the app tsconfig does not allow it.
import { daysBetween, formatDate, formatEnglishOrdinal, formatYmd, parseYmd, toLocalYmd } from "../src/helpers/DateFormat.ts";

const day = new Date(2026, 8, 27); // 27 Sep 2026, local

test("en-US short and long", () => {
  assert.equal(formatDate(day, "en-US", "short"), "Sep 27, 2026");
  assert.equal(formatDate(day, "en-US", "long"), "September 27, 2026");
});

test("Gregorian year for locales whose default calendar is not Gregorian", () => {
  for (const locale of ["th-TH", "fa-IR", "ar-SA", "ar"]) {
    const out = formatDate(day, locale, "long");
    const latin = out.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
      .replace(/[๐-๙]/g, d => String(d.charCodeAt(0) - 0x0E50));
    assert.ok(latin.includes("2026"), `${locale}: ${out}`);
    assert.ok(!latin.includes("2569") && !latin.includes("1405") && !latin.includes("1448"), `${locale} not Gregorian: ${out}`);
  }
});

test("server days are calendar days, not shifted by time zone", () => {
  assert.equal(formatYmd("2026-01-01", "en-US", "short"), "Jan 1, 2026");
  assert.equal(formatYmd("2026-12-31 23:00:00", "en-US", "short"), "Dec 31, 2026");
  assert.equal(formatYmd("", "en-US"), "");
  assert.equal(formatYmd("2026-13-01", "en-US"), "");
  assert.equal(parseYmd("garbage"), null);
});

test("local today and day differences", () => {
  // Late evening local time: toISOString() would already be tomorrow in UTC- zones
  // or still yesterday in UTC+ zones; the local date must stay the same day.
  assert.equal(toLocalYmd(new Date(2026, 2, 14, 23, 30)), "2026-03-14");
  assert.equal(toLocalYmd(new Date(2026, 2, 14, 0, 15)), "2026-03-14");
  assert.equal(daysBetween(new Date(2026, 2, 14, 23, 0), new Date(2026, 2, 15, 0, 30)), 1);
  assert.equal(daysBetween(new Date(2026, 2, 14), new Date(2026, 2, 14, 22)), 0);
});

test("English account-card ordinal", () => {
  assert.equal(formatEnglishOrdinal(new Date(2027, 0, 23)), "23rd January, 2027");
  assert.equal(formatEnglishOrdinal(new Date(2027, 0, 11)), "11th January, 2027");
  assert.equal(formatEnglishOrdinal(new Date(2027, 0, 1)), "1st January, 2027");
});
