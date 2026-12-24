import sitesJson from "./sites.json";

/**
 * One Superbook WordPress site the app can talk to (A1).
 *
 * This folder is the only place in the app that may contain a Superbook
 * address. Everything else reads it from getActiveSite(); see
 * scripts/check-site-domains.js, which fails the check if that slips.
 */
export interface SiteEntry {
  /** Stable id, also used to scope saved data per site (A3). Never change an id once shipped. */
  id: string;
  /** Name for logs and a future site picker. */
  label: string;
  /** e.g. "https://learn.superbookacademy.com" (no trailing slash) */
  siteUrl: string;
  /** REST base of the superbook/v1 plugin routes. */
  apiBase: string;
  /** Device-flow sign-in base. */
  oauthBase: string;
  /** Sent with sign-in requests. The plugin does not check it yet, so "freeplay" is a placeholder. */
  clientId: string;
  /** Language the site's lessons are written in. */
  contentLanguage: string;
  /** App UI languages this site offers; the first one is the fallback. */
  appLanguages: string[];
  /** Logo key; only "superbook" exists today. */
  logo: string;
  /** Full privacy policy URL shown on the Privacy Policy screen (A9). */
  privacyUrl: string;
  /** True for right-to-left sites (Arabic). Used by the direction lock (A8). */
  rtl: boolean;
  /** Only enabled sites can be picked in a release build. */
  enabled: boolean;
  /** Development-only entry; selectable only through EXPO_PUBLIC_SITE_ID. */
  devOnly?: boolean;
  /**
   * C1: fallback category term IDs, used only until the site's GET /info has
   * answered once (or for sites still on plugin 1.0.0, which has no /info).
   */
  categories?: Record<CategoryKey, number>;
}

/**
 * A school type's stable key, matching the plugin's /info "categories[].key".
 * "primary" and "preschool" have app artwork; a site can add more.
 */
export type CategoryKey = string;

interface SitesFile {
  defaultSiteId: string;
  sites: SiteEntry[];
}

const registry = sitesJson as SitesFile;

export const SITES: readonly SiteEntry[] = registry.sites;

export function getSite(id: string | null | undefined): SiteEntry | null {
  if (!id) return null;
  return SITES.find(s => s.id === id) || null;
}

/** Sites a user may be put on in a release build. */
export function getEnabledSites(): SiteEntry[] {
  return SITES.filter(s => s.enabled && !s.devOnly);
}

/**
 * Pure resolution rule, exported for the registry check script.
 * 1. EXPO_PUBLIC_SITE_ID (build-time override for testing, e.g. "us-dev"), if it names a known site.
 * 2. defaultSiteId, if enabled.
 * 3. The first enabled site.
 */
export function resolveActiveSite(overrideId?: string | null): SiteEntry {
  const override = getSite(overrideId);
  if (override) return override;
  const fallback = getSite(registry.defaultSiteId);
  if (fallback && fallback.enabled) return fallback;
  const firstEnabled = getEnabledSites()[0];
  if (firstEnabled) return firstEnabled;
  throw new Error("[sites] sites.json has no enabled site");
}

let active: SiteEntry | null = null;

/**
 * The site this install talks to. At launch there is one enabled site
 * (en-US), so this is fixed; language/region-based choice comes with A7.
 */
export function getActiveSite(): SiteEntry {
  if (!active) {
    const overrideId = process.env.EXPO_PUBLIC_SITE_ID;
    active = resolveActiveSite(overrideId);
    if (overrideId && active.id !== overrideId) console.warn(`[sites] Unknown EXPO_PUBLIC_SITE_ID "${overrideId}", using ${active.id}`);
    console.log(`[sites] Active site: ${active.id} (${active.siteUrl})`);
  }
  return active;
}

/** "https://learn.superbookacademy.com/privacy-policy" -> "learn.superbookacademy.com/privacy-policy", for display. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}
