/**
 * Superbook API reads must come from the site, not from a cache.
 *
 * React Native on Android sends fetch through OkHttp with a 10 MB disk cache
 * (OkHttpClientProvider, "http-cache"), and WP Engine marks REST replies
 * "cache-control: max-age=600". So a GET could be answered from the TV's own
 * cache for up to 10 minutes: a renamed school type, a newly scheduled
 * lesson or a renewed membership wouldn't show until then.
 *
 * freshRequest() makes every GET to /wp-json/superbook/v1/ ask the site:
 * "Cache-Control: no-cache" makes OkHttp go to the network, and a "_=<time>"
 * query parameter gets past any proxy or edge cache (WordPress ignores it).
 * Offline, the request fails as usual and callers fall back to what they
 * saved (e.g. SiteInfo's cached /info). Pure: tested with plain node.
 */

const API_MARKER = "/wp-json/superbook/v1/";

export function isSiteApiRead(url: string, method?: string): boolean {
  const m = (method || "GET").toUpperCase();
  return (m === "GET" || m === "HEAD") && url.includes(API_MARKER) && !url.includes(API_MARKER + "auth/");
}

/** URL with "_=<now>" added (or replaced). */
export function withCacheBuster(url: string, now: number = Date.now()): string {
  const hashAt = url.indexOf("#");
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  if (/([?&])_=[^&]*/.test(base)) return base.replace(/([?&])_=[^&]*/, `$1_=${now}`) + hash;
  return `${base}${base.includes("?") ? "&" : "?"}_=${now}${hash}`;
}

/** Same request, made to skip caches when it's a Superbook API read. Other requests are returned unchanged. */
export function freshRequest(input: any, init?: any, now: number = Date.now()): [any, any] {
  if (typeof input !== "string" || !isSiteApiRead(input, init?.method)) return [input, init];
  const noCache = { "Cache-Control": "no-cache", Pragma: "no-cache" };
  let headers: any = init?.headers;
  if (headers && typeof headers.set === "function") {
    headers.set("Cache-Control", "no-cache");
    headers.set("Pragma", "no-cache");
  } else {
    headers = { ...(headers || {}), ...noCache };
  }
  return [withCacheBuster(input, now), { ...(init || {}), headers }];
}
