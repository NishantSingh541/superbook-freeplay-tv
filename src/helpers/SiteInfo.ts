import { CachedData } from "./CachedData";
import { StorageKeys } from "./StorageKeys";
import { TimeoutHelper } from "./TimeoutHelper";
import { getActiveSite, type CategoryKey } from "../sites";

/**
 * C1: per-site details from the plugin's public GET /info (plugin 1.1.0+),
 * mainly the Preschool and Primary category term IDs, which differ per site.
 *
 * Order of truth: last /info answer saved on this TV -> the site's fallback
 * IDs in sites.json -> nothing. The cache means it works offline after the
 * first successful launch. A site still on plugin 1.0.0 (no /info, HTTP 404)
 * keeps using the sites.json fallback, so the US live site works
 * before and after its plugin upgrade.
 */

export interface SiteInfoCategory {
  key: string;
  id: number;
  label?: string;
  exists?: boolean;
}

export interface SiteInfoData {
  version?: string;
  categories: SiteInfoCategory[];
  privacy_url?: string;
  activate_url?: string;
  /** When this TV last got it from the site (ms). */
  fetchedAt: number;
}

const INFO_TIMEOUT_MS = 10000;

let info: SiteInfoData | null = null;
let loadPromise: Promise<void> | null = null;

/** Keep only well-formed categories; a site may report one as missing (exists: false). */
function parseInfo(raw: any): SiteInfoData | null {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.categories)) return null;
  const categories: SiteInfoCategory[] = raw.categories
    .filter((c: any) => c && typeof c.key === "string" && Number.isFinite(Number(c.id)) && Number(c.id) > 0 && c.exists !== false)
    .map((c: any) => ({ key: c.key, id: Number(c.id), label: typeof c.label === "string" ? c.label : undefined, exists: c.exists }));
  return {
    version: typeof raw.version === "string" ? raw.version : undefined,
    categories,
    privacy_url: typeof raw.privacy_url === "string" && raw.privacy_url ? raw.privacy_url : undefined,
    activate_url: typeof raw.activate_url === "string" && raw.activate_url ? raw.activate_url : undefined,
    fetchedAt: Date.now()
  };
}

export class SiteInfo {
  /** Read the cached answer, then refresh from the site in the background. Safe to call more than once. */
  static load(): Promise<void> {
    if (!loadPromise) {
      loadPromise = (async () => {
        try {
          const cached = await CachedData.getAsyncStorage(StorageKeys.siteInfo());
          if (cached && Array.isArray(cached.categories)) info = cached as SiteInfoData;
        } catch {
          // no cache yet
        }
        SiteInfo.log("cache");
      })();
      // Network refresh is not awaited by load(): screens use the cache or fallback right away.
      loadPromise.then(() => SiteInfo.refresh());
    }
    return loadPromise;
  }

  /** Fetch GET /info now and save it. Never throws; a failure keeps what we had. */
  static async refresh(): Promise<boolean> {
    const site = getActiveSite();
    try {
      const res = await TimeoutHelper.withTimeout(fetch(`${site.apiBase}/info`, { headers: { Accept: "application/json" } }), INFO_TIMEOUT_MS, "loading site info");
      if (res.status === 404) {
        console.log(`[SiteInfo] ${site.id}: no /info (plugin older than 1.1.0), using sites.json fallback`);
        return false;
      }
      if (!res.ok) {
        console.warn(`[SiteInfo] ${site.id}: /info returned ${res.status}, keeping ${info ? "cached" : "fallback"} values`);
        return false;
      }
      const parsed = parseInfo(await res.json());
      if (!parsed || parsed.categories.length === 0) {
        console.warn(`[SiteInfo] ${site.id}: /info has no usable categories, keeping ${info ? "cached" : "fallback"} values`);
        return false;
      }
      info = parsed;
      await CachedData.setAsyncStorage(StorageKeys.siteInfo(), parsed);
      SiteInfo.log("site");
      return true;
    } catch (err) {
      console.warn(`[SiteInfo] ${site.id}: /info unreachable, keeping ${info ? "cached" : "fallback"} values:`, err);
      return false;
    }
  }

  /**
   * Wait until category IDs are known: the cache or fallback if present,
   * otherwise (first launch on a site with no fallback) the network answer.
   */
  static async ensure(): Promise<void> {
    await SiteInfo.load();
    if (SiteInfo.getCategoryId("preschool") === null && SiteInfo.getCategoryId("primary") === null) await SiteInfo.refresh();
  }

  /** Term ID for a school type on the active site, or null if this site doesn't have it. */
  static getCategoryId(key: CategoryKey): number | null {
    const fromSite = info?.categories.find(c => c.key === key);
    if (fromSite) return fromSite.id;
    const fallback = getActiveSite().categories?.[key];
    return typeof fallback === "number" ? fallback : null;
  }

  /** Reverse lookup: "preschool" / "primary" for a term ID, or null. */
  static getCategoryKey(id: number | null | undefined): CategoryKey | null {
    if (id === null || id === undefined) return null;
    for (const key of ["preschool", "primary"] as CategoryKey[]) {
      if (SiteInfo.getCategoryId(key) === id) return key;
    }
    return null;
  }

  private static log(source: "cache" | "site"): void {
    const pre = SiteInfo.getCategoryId("preschool");
    const prim = SiteInfo.getCategoryId("primary");
    const from = info ? (source === "site" ? `site /info v${info.version ?? "?"}` : "cached /info") : "sites.json fallback";
    console.log(`[SiteInfo] ${getActiveSite().id}: preschool=${pre ?? "none"} primary=${prim ?? "none"} (from ${from})`);
  }
}
