import { DateHelper } from "./DateHelper";
import { rtlText } from "./TextDirection";

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…"
};

const BREAKS = /<\s*(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi;
const TAGS = /<\/?[a-z][^>]*>/gi;

const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });

/**
 * WordPress/ACF titles can arrive with HTML in them ("Tom &amp; Jerry", "Faith<br>Hope",
 * "<em>First</em> Day"). The app shows plain text, so strip tags and decode entities.
 */
export const decodeEntities = (s?: string | null): string => {
  if (!s) return "";
  let out = s.replace(BREAKS, " ").replace(TAGS, "");
  out = decode(out);
  out = out.replace(BREAKS, " ").replace(TAGS, ""); // tags that were stored escaped (&lt;b&gt;)
  // A8: right-to-left titles from the site (Arabic, Farsi) read right to left even when they start with a Latin word.
  return rtlText(out.replace(/\s+/g, " ").trim());
};

/** "2026-09-27" -> "Sep 27, 2026" (or "September 27, 2026") in the app's locale, Gregorian (A6). */
export const formatScheduleDate = (ymd?: string | null, style: "short" | "long" = "short"): string =>
  DateHelper.formatYmd(ymd, style);

/** Account card dates: "2027-01-23" -> "23rd January, 2027" in English, the long local style otherwise (A6). */
export const formatLongDate = (ymd?: string | null): string => DateHelper.formatAccountDate(ymd);
