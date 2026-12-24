/**
 * C1 follow-up: a site can have any number of school types (categories), not
 * just Preschool and Primary. Pure helpers (no React Native imports) so they
 * can be tested with plain node; SiteInfo wraps them with cache and network.
 */

export interface SiteCategory {
  /** Stable key from the plugin, e.g. "preschool", "primary", "teens". */
  key: string;
  /** WordPress term ID on this site. */
  id: number;
  /** Name the site gives it, in the site's language. */
  label?: string;
  exists?: boolean;
  /** Site's own artwork (plugin 1.2.0+ ACF fields), absolute https URLs. */
  browseImage?: string;
  todayImage?: string;
}

const httpsUrl = (v: unknown): string | undefined => (typeof v === "string" && /^https:\/\//i.test(v.trim()) ? v.trim() : undefined);

/** Keys the app has its own artwork and translated names for. */
export const KNOWN_CATEGORY_KEYS = ["primary", "preschool"] as const;

/**
 * Keep well-formed categories from /info, in the order the site sends them.
 * Drops ones the site reports as missing (exists: false), bad IDs, and
 * repeated keys or IDs (the first one wins).
 */
export function parseCategories(raw: unknown): SiteCategory[] {
  if (!Array.isArray(raw)) return [];
  const seenKeys = new Set<string>();
  const seenIds = new Set<number>();
  const out: SiteCategory[] = [];
  for (const c of raw as any[]) {
    if (!c || typeof c.key !== "string" || !c.key.trim() || c.exists === false) continue;
    const id = Number(c.id);
    if (!Number.isInteger(id) || id <= 0) continue;
    const key = c.key.trim();
    if (seenKeys.has(key) || seenIds.has(id)) continue;
    seenKeys.add(key);
    seenIds.add(id);
    out.push({
      key,
      id,
      label: typeof c.label === "string" && c.label.trim() ? c.label.trim() : undefined,
      exists: c.exists,
      browseImage: httpsUrl(c.browse_image ?? c.browseImage),
      todayImage: httpsUrl(c.today_image ?? c.todayImage)
    });
  }
  return out;
}

/** sites.json fallback ({"primary":454,"preschool":455}) as a list, keeping its order. */
export function fallbackCategories(fallback: Record<string, number> | undefined): SiteCategory[] {
  if (!fallback) return [];
  return parseCategories(Object.entries(fallback).map(([key, id]) => ({ key, id })));
}

/** The site's list when it sent one, otherwise the fallback. */
export function pickCategories(fromSite: SiteCategory[] | null | undefined, fallback: Record<string, number> | undefined): SiteCategory[] {
  return fromSite && fromSite.length > 0 ? fromSite : fallbackCategories(fallback);
}

export function findById(list: SiteCategory[], id: number | null | undefined): SiteCategory | null {
  if (id === null || id === undefined) return null;
  return list.find(c => c.id === Number(id)) ?? null;
}

export function findByKey(list: SiteCategory[], key: string): SiteCategory | null {
  return list.find(c => c.key === key) ?? null;
}

/** True when two lists would show differently (order, IDs, labels or images). */
export function sameCategories(a: SiteCategory[], b: SiteCategory[]): boolean {
  const sig = (l: SiteCategory[]) => JSON.stringify(l.map(c => [c.key, c.id, c.label ?? "", c.browseImage ?? "", c.todayImage ?? ""]));
  return sig(a) === sig(b);
}

/** One line for the log: 'primary=454 "Primary School", teens=812 "Teens"'. */
export function describeCategories(list: SiteCategory[]): string {
  return list.length ? list.map(c => `${c.key}=${c.id}${c.label ? ` "${c.label}"` : ""}`).join(", ") : "none";
}

type TFn = (key: string, fallback: string) => string;

/**
 * Name to show for a school type: the app's translated name for the two it
 * knows, otherwise the label the site sent, otherwise "".
 */
export function categoryName(t: TFn, category: SiteCategory | null | undefined): string {
  if (!category) return "";
  if (category.key === "primary") return t("cbnToday.primaryCategory", "Primary School");
  if (category.key === "preschool") return t("cbnToday.preschoolCategory", "Preschool");
  return category.label ?? "";
}
