/**
 * A7: choose the app language from the TV's locale list, limited to the
 * languages the active site offers. Pure (no app imports) so it can be tested
 * with plain Node: scripts/test-language.ts.
 *
 * Rules:
 * - Use the full tag (language, script, region), not just the language code.
 * - Legacy codes: "in" -> "id" (Indonesian), "iw" -> "he", "ji" -> "yi".
 * - Chinese: Hong Kong, Macau and Taiwan, or an explicit Hant script, are
 *   Traditional and never fall back to Simplified (zh-Hans), and vice versa.
 * - Only languages in the site's appLanguages can be chosen; if none of the
 *   TV's languages match, the site's first (main) language is used.
 */

export interface DeviceLocale {
  languageTag?: string | null;
  languageCode?: string | null;
  scriptCode?: string | null;
  regionCode?: string | null;
}

interface ParsedTag {
  language: string;
  script?: string;
  region?: string;
}

const LEGACY: Record<string, string> = { in: "id", iw: "he", ji: "yi" };
const TRADITIONAL_REGIONS = new Set(["HK", "MO", "TW"]);

/** "zh-hant-hk" / "zh_HK" / "in-ID" -> { language, script, region }, normalised. */
export function parseTag(tag: string): ParsedTag | null {
  const parts = tag.replace(/_/g, "-").split("-").filter(Boolean);
  if (!parts.length || !/^[a-zA-Z]{2,3}$/.test(parts[0])) return null;
  const language = LEGACY[parts[0].toLowerCase()] ?? parts[0].toLowerCase();
  let script: string | undefined;
  let region: string | undefined;
  for (const p of parts.slice(1)) {
    if (!script && /^[a-zA-Z]{4}$/.test(p)) script = p[0].toUpperCase() + p.slice(1).toLowerCase();
    else if (!region && /^([a-zA-Z]{2}|\d{3})$/.test(p)) region = p.toUpperCase();
  }
  if (language === "zh" && !script) script = region && TRADITIONAL_REGIONS.has(region) ? "Hant" : "Hans";
  return { language, script, region };
}

function fromDevice(d: DeviceLocale): ParsedTag | null {
  const parsed = d.languageTag ? parseTag(d.languageTag) : d.languageCode ? parseTag(d.languageCode) : null;
  if (!parsed) return null;
  // expo-localization can report script/region separately from the tag.
  if (!parsed.region && d.regionCode) parsed.region = d.regionCode.toUpperCase();
  if (d.scriptCode && !(d.languageTag && /-[A-Za-z]{4}(-|$)/.test(d.languageTag))) parsed.script = d.scriptCode;
  if (parsed.language === "zh" && parsed.region && TRADITIONAL_REGIONS.has(parsed.region) && !d.scriptCode) parsed.script = "Hant";
  return parsed;
}

/** Scripts conflict only when both are known and differ (zh-Hant vs zh-Hans). */
const scriptsCompatible = (a?: string, b?: string) => !a || !b || a === b;

/**
 * @param devices      TV locales in preference order (expo-localization getLocales()).
 * @param siteLanguages the active site's appLanguages, main language first.
 * @returns one entry of siteLanguages, exactly as written there.
 */
export function resolveLanguage(devices: DeviceLocale[], siteLanguages: string[]): string {
  if (!siteLanguages.length) return "en";
  const site = siteLanguages.map(tag => ({ tag, parsed: parseTag(tag) }));

  for (const device of devices) {
    const d = fromDevice(device);
    if (!d) continue;
    const sameLanguage = site.filter(s => s.parsed && s.parsed.language === d.language && scriptsCompatible(s.parsed.script, d.script));
    if (!sameLanguage.length) continue;
    // Best: same region (pt-BR on a pt-BR TV). Next: a site entry with no region
    // ("en" for an en-IN TV). Last: the first entry of that language.
    const sameRegion = sameLanguage.find(s => s.parsed!.region && s.parsed!.region === d.region);
    if (sameRegion) return sameRegion.tag;
    const generic = sameLanguage.find(s => !s.parsed!.region);
    return (generic ?? sameLanguage[0]).tag;
  }
  return siteLanguages[0];
}
