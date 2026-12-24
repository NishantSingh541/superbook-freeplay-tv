import { freshRequest } from "./FreshFetch";
/**
 * Tracks whether this TV's sign-in is still accepted by the Superbook server.
 *
 * Every API call to /wp-json/superbook/v1/ goes through fetch, so we watch the
 * responses: a 401 means the token was rejected (expired, revoked, or the account
 * was removed); any successful response means the sign-in works again.
 * Pairing calls (/auth/...) are ignored.
 */
type Listener = (expired: boolean) => void;

/**
 * Whether the Superbook site could be reached. The provider package turns a network error into
 * "no data" (null or []), which looks the same as "nothing scheduled"; screens use this to tell
 * "offline" apart and fall back to what they saved. Counts API calls that failed with no reply.
 */
export const SiteReach = {
  failures: 0,
  lastFailureAt: 0,
  lastReplyAt: 0,
  /** Run fn and report whether any Superbook API call failed to reach the site meanwhile. */
  async track<T>(fn: () => Promise<T>): Promise<{ value: T; unreachable: boolean }> {
    const before = SiteReach.failures;
    const value = await fn();
    return { value, unreachable: SiteReach.failures > before };
  }
};

const API_MARKER = "/wp-json/superbook/v1/";

export class AuthStatus {
  static expired = false;
  private static listeners = new Set<Listener>();
  private static installed = false;

  static subscribe(listener: Listener): () => void {
    AuthStatus.listeners.add(listener);
    return () => { AuthStatus.listeners.delete(listener); };
  }

  static set(expired: boolean): void {
    if (AuthStatus.expired === expired) return;
    AuthStatus.expired = expired;
    if (expired) console.warn("[AuthStatus] Server rejected this TV's sign-in (401) - showing Reconnect");
    else console.log("[AuthStatus] Sign-in accepted again");
    AuthStatus.listeners.forEach(l => { try { l(expired); } catch { /* ignore */ } });
  }

  /** Wrap global fetch once so every Superbook API response updates the status and API reads skip caches. */
  static installFetchWatcher(): void {
    if (AuthStatus.installed) return;
    const g: any = globalThis as any;
    const original = g.fetch;
    if (typeof original !== "function") return;
    AuthStatus.installed = true;

    g.fetch = async (input: any, init?: any) => {
      // Superbook API reads always go to the site, never the TV's HTTP cache (see FreshFetch.ts).
      const [freshInput, freshInit] = freshRequest(input, init);
      const isApi = typeof input === "string" && input.includes(API_MARKER);
      let res: any;
      try {
        res = await original(freshInput, freshInit);
      } catch (err) {
        if (isApi) { SiteReach.failures += 1; SiteReach.lastFailureAt = Date.now(); }
        throw err;
      }
      if (isApi) SiteReach.lastReplyAt = Date.now();
      try {
        const url: string = typeof input === "string" ? input : (input && input.url) || "";
        if (url.includes(API_MARKER) && !url.includes(API_MARKER + "auth/")) {
          if (res.status === 401) AuthStatus.set(true);
          else if (res.ok) AuthStatus.set(false);
        }
      } catch {
        // never let the watcher break a request
      }
      return res;
    };
  }
}
