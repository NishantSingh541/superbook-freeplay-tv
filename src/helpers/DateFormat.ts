/**
 * A6: date formatting with no app imports, so it can be tested with plain Node
 * (scripts/test-date-format.ts). Use DateHelper in app code; it supplies the locale.
 *
 * Rules (work order v3):
 * - Always the Gregorian calendar, whatever the locale's default (Thai Buddhist,
 *   Persian, Islamic...). The schedule on the website is Gregorian.
 * - Month names, order and digits follow the locale.
 * - "YYYY-MM-DD" strings from the server are calendar days, not instants: they are
 *   parsed as local dates so no time zone can move them to the day before.
 */

export type DateStyle = "short" | "long";

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-09-27" (or "2026-09-27 10:00:00") -> local Date at midnight, or null. */
export function parseYmd(ymd?: string | null): Date | null {
  if (!ymd) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(year, month - 1, day);
}

/** Local calendar day as "YYYY-MM-DD" (not UTC, unlike toISOString). */
export function toLocalYmd(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Whole local calendar days from a to b (b - a), ignoring time of day and DST. */
export function daysBetween(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}

const OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { year: "numeric", month: "short", day: "numeric" },
  long: { year: "numeric", month: "long", day: "numeric" }
};

const ENGLISH_MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"
];

/** Last resort when Intl is missing or ignores the calendar option: "Sep 27, 2026" / "September 27, 2026". */
function fallbackFormat(date: Date, style: DateStyle): string {
  const month = ENGLISH_MONTHS[date.getMonth()];
  return `${style === "long" ? month : month.slice(0, 3)} ${date.getDate()}, ${date.getFullYear()}`;
}

const formatterCache = new Map<string, Intl.DateTimeFormat | null>();

/** A Gregorian formatter for this locale, or null if this JS engine can't give one. */
function gregorianFormatter(locale: string, style: DateStyle): Intl.DateTimeFormat | null {
  const cacheKey = `${locale}|${style}`;
  if (formatterCache.has(cacheKey)) return formatterCache.get(cacheKey)!;
  let result: Intl.DateTimeFormat | null = null;
  if (typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function") {
    // Try the option first, then the Unicode extension; some engines honour only one.
    const attempts: [string, Intl.DateTimeFormatOptions][] = [
      [locale, { ...OPTIONS[style], calendar: "gregory" }],
      [`${locale.split("-u-")[0]}-u-ca-gregory`, OPTIONS[style]]
    ];
    for (const [tag, opts] of attempts) {
      try {
        const f = new Intl.DateTimeFormat(tag, opts);
        const calendar = f.resolvedOptions().calendar;
        // Some engines (older Hermes) don't report the calendar; then check that a
        // known date comes out with its Gregorian year.
        if (calendar === "gregory" || (calendar === undefined && f.format(new Date(2026, 0, 15)).includes("2026"))) {
          result = f;
          break;
        }
      } catch {
        // invalid tag or unsupported option: try the next one
      }
    }
  }
  formatterCache.set(cacheKey, result);
  return result;
}

/** Format a Date in the given locale, Gregorian calendar. */
export function formatDate(date: Date, locale: string, style: DateStyle = "short"): string {
  if (Number.isNaN(date.getTime())) return "";
  const f = gregorianFormatter(locale || "en-US", style);
  return f ? f.format(date) : fallbackFormat(date, style);
}

/** Format a server "YYYY-MM-DD" day in the given locale; "" if it can't be parsed. */
export function formatYmd(ymd: string | null | undefined, locale: string, style: DateStyle = "short"): string {
  const d = parseYmd(ymd);
  return d ? formatDate(d, locale, style) : "";
}

/** English-only account-card style kept from the original design: "23rd January, 2027". */
export function formatEnglishOrdinal(date: Date): string {
  const day = date.getDate();
  const v = day % 100;
  const last = day % 10;
  const suffix = v >= 11 && v <= 13 ? "th" : last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th";
  return `${day}${suffix} ${ENGLISH_MONTHS[date.getMonth()]}, ${date.getFullYear()}`;
}
