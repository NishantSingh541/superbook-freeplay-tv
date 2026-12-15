import * as Localization from "expo-localization";
import i18n from "../i18n";
import { DateStyle, formatDate, formatEnglishOrdinal, formatYmd, parseYmd, toLocalYmd } from "./DateFormat";

/**
 * A6: the one place app code formats dates. Gregorian always; month names and
 * order follow the app language, with the TV's region when it matches that
 * language (en-GB TV -> "27 Sept 2026", en-US TV -> "Sep 27, 2026").
 */
let logged = false;

export class DateHelper {
  /** BCP 47 tag used for dates: the TV's locale if it speaks the app language, else the app language. */
  static getLocale(): string {
    const appLanguage = (i18n.language || "en").split("-")[0];
    const device = Localization.getLocales()[0];
    const locale = device?.languageTag && device.languageCode === appLanguage ? device.languageTag : appLanguage;
    if (!logged) {
      logged = true;
      // A6.4: shows on the TV which locale and calendar dates use.
      console.log(`[Dates] locale=${locale} device=${device?.languageTag ?? "?"} sample=${formatDate(new Date(2026, 8, 27), locale, "long")} today=${toLocalYmd(new Date())}`);
    }
    return locale;
  }

  /** Server day "2026-09-27" -> "Sep 27, 2026" (short) or "September 27, 2026" (long). */
  static formatYmd(ymd?: string | null, style: DateStyle = "short"): string {
    return formatYmd(ymd, DateHelper.getLocale(), style);
  }

  /** Timestamp (ms) or Date -> local calendar day in the same styles. */
  static formatDate(value?: number | Date | null, style: DateStyle = "short"): string {
    if (value === undefined || value === null) return "";
    return formatDate(value instanceof Date ? value : new Date(value), DateHelper.getLocale(), style);
  }

  /** Account card dates. English keeps the original "23rd January, 2027" design; other languages use the long style. */
  static formatAccountDate(ymd?: string | null): string {
    const d = parseYmd(ymd);
    if (!d) return "";
    return DateHelper.getLocale().startsWith("en") ? formatEnglishOrdinal(d) : formatDate(d, DateHelper.getLocale(), "long");
  }

  /** Today on this TV's clock as "YYYY-MM-DD" (local, not UTC). */
  static todayYmd(now: Date = new Date()): string {
    return toLocalYmd(now);
  }
}
