import { CachedData } from "./CachedData";
import { StorageKeys } from "./StorageKeys";
import { TimeoutHelper } from "./TimeoutHelper";
import { rtlText } from "./TextDirection";
import { getActiveSite, type CategoryKey } from "../sites";
import { parseCategories, pickCategories, findById, findByKey, describeCategories, sameCategories, type SiteCategory } from "./SiteCategories";

/**
 * C1: per-site details from the plugin's public GET /info (plugin 1.1.0+),
 * mainly the site's school types (categories): their term IDs, labels and
 * order. A site may have one, two or more.
 *
 * Order of truth: last /info answer saved on this TV -> the site's fallback
 * list in sites.json -> nothing. The cache means it works offline after the
 * first successful launch. A site still on plugin 1.0.0 (no /info, HTTP 404)
 * keeps using the sites.json fallback, so the US live site works
 * before and after its plugin upgrade.
 */

export type SiteInfoCategory = SiteCategory;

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
const listeners = new Set<() => void>();

function parseInfo(raw: any): SiteInfoData | null {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.categories)) return null;
  return {
    version: typeof raw.version === "string" ? raw.version : undefined,
    categories: parseCategories(raw.categories),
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
          // Re-check the cached list too, in case an older build saved it.
          if (cached && Array.isArray(cached.categories)) info = { ...(cached as SiteInfoData), categories: parseCategories(cached.categories) };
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
      const before = SiteInfo.getCategories();
      info = parsed;
      await CachedData.setAsyncStorage(StorageKeys.siteInfo(), parsed);
      SiteInfo.log("site");
      // The admin added, hid, reordered or re-imaged a school type since the cached copy:
      // let open screens redraw now instead of on the next launch.
      if (!sameCategories(before, SiteInfo.getCategories())) {
        console.log(`[SiteInfo] ${site.id}: school types changed, refreshing screens`);
        listeners.forEach(fn => { try { fn(); } catch (e) { console.warn("[SiteInfo] listener failed", e); } });
      }
      return true;
    } catch (err) {
      console.warn(`[SiteInfo] ${site.id}: /info unreachable, keeping ${info ? "cached" : "fallback"} values:`, err);
      return false;
    }
  }

  /**
   * Wait until the category list is known: the cache or fallback if present,
   * otherwise (first launch on a site with no fallback) the network answer.
   */
  static async ensure(): Promise<void> {
    await SiteInfo.load();
    if (SiteInfo.getCategories().length === 0) await SiteInfo.refresh();
  }

  /** Called after a refresh changes the school types. Returns an unsubscribe function. */
  static subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }

  /** The active site's school types, in the site's order. */
  static getCategories(): SiteInfoCategory[] {
    // A8: right-to-left labels (Arabic, Farsi) read right to left even when they start with a Latin word.
    return pickCategories(info?.categories, getActiveSite().categories).map(c => (c.label ? { ...c, label: rtlText(c.label) } : c));
  }

  /** Term ID for a school type on the active site, or null if this site doesn't have it. */
  static getCategoryId(key: CategoryKey): number | null {
    return findByKey(SiteInfo.getCategories(), key)?.id ?? null;
  }

  /** Reverse lookup: the key ("primary", "teens"...) for a term ID, or null. */
  static getCategoryKey(id: number | null | undefined): CategoryKey | null {
    return findById(SiteInfo.getCategories(), id)?.key ?? null;
  }

  /** The category itself for a term ID, or null. */
  static getCategory(id: number | null | undefined): SiteInfoCategory | null {
    return findById(SiteInfo.getCategories(), id);
  }

  private static log(source: "cache" | "site"): void {
    const from = info ? (source === "site" ? `site /info v${info.version ?? "?"}` : "cached /info") : "sites.json fallback";
    console.log(`[SiteInfo] ${getActiveSite().id}: ${describeCategories(SiteInfo.getCategories())} (from ${from})`);
  }
}
