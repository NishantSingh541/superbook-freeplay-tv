/**
 * A8: text in right-to-left languages (Arabic, Farsi, Hebrew, Urdu) reads
 * right to left, in either layout direction (LayoutDirection.ts mirrors the
 * layout only for right-to-left sites).
 *
 * Android already lays out each line by its first "strong" letter, so Arabic
 * words, punctuation and numbers come out right. The one case it gets wrong
 * is RTL text that starts with a Latin word, e.g. "Superbook: درس اليوم!",
 * which Android would treat as a left-to-right line (the "!" lands on the
 * wrong side). rtlText() fixes that by putting an invisible right-to-left
 * mark (U+200F) in front. Pure: no React Native imports, tested with node.
 */

const RLM = "\u200F";
// Hebrew, Arabic, Syriac, Thaana, NKo, Samaritan, Mandaic, Arabic Extended, Arabic presentation forms.
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
// Strong left-to-right letters (Latin, Greek, Cyrillic, CJK and other scripts written LTR).
// The ranges include combining marks (Thai, Devanagari vowels); that's fine for "is this a strong LTR letter".
// eslint-disable-next-line no-misleading-character-class
const LTR_CHAR = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u052F\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u1100-\u11FF\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;

/** Language codes written right to left. */
const RTL_LANGUAGES = new Set([
  "ar", "fa", "he", "iw", "ur", "ps", "sd", "ug", "yi", "dv", "ckb"
]);

/** True for a language tag written right to left ("ar", "fa-IR", "he"). */
export function isRtlLanguage(tag: string | null | undefined): boolean {
  if (!tag) return false;
  return RTL_LANGUAGES.has(tag.toLowerCase().split(/[-_]/)[0]);
}

/** Direction of the first strong letter, or null if there is none (only digits, punctuation, spaces). */
export function firstStrongDirection(text: string): "rtl" | "ltr" | null {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return "rtl";
    if (LTR_CHAR.test(ch)) return "ltr";
  }
  return null;
}

/**
 * Text that contains right-to-left letters but would start as a left-to-right
 * line gets a leading right-to-left mark. Everything else is returned as is,
 * so English text is never touched.
 */
export function rtlText<T>(text: T): T {
  if (typeof text !== "string" || !text || text.startsWith(RLM) || !RTL_CHAR.test(text)) return text;
  return (firstStrongDirection(text) === "rtl" ? text : RLM + text) as unknown as T;
}
