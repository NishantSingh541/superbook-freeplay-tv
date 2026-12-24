import { I18nManager } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { reloadAppAsync } from "expo";
import { getActiveSite } from "../sites";
import { StorageKeys } from "./StorageKeys";

/**
 * A8 (work order): the layout direction follows the site, never the TV's
 * language. An English site stays left-to-right on a TV set to Arabic; a
 * right-to-left site (rtl: true in sites.json: Arabic, Farsi) gets the
 * mirrored layout on any TV. Text in right-to-left languages also reads
 * right to left (TextDirection.ts).
 *
 * Android only applies a direction change when React Native starts, so when
 * the saved direction differs from the site's (either way), the app restarts
 * itself once.
 */
export class LayoutDirection {
  /** The site wants the mirrored (right-to-left) layout. */
  static get wantRtl(): boolean {
    // EXPO_PUBLIC_FORCE_RTL=1 is a build-time switch for testing the mirrored layout against an
    // English site's real content (e.g. us-dev); release builds never set it.
    return process.env.EXPO_PUBLIC_FORCE_RTL === "1" || !!getActiveSite().rtl;
  }

  /**
   * Save the site's direction for the next start and say whether the
   * current layout already matches it. Call at module load, before the
   * first screen renders.
   */
  static apply(): boolean {
    const want = LayoutDirection.wantRtl;
    I18nManager.allowRTL(want);
    I18nManager.forceRTL(want);
    const ok = I18nManager.isRTL === want;
    console.log(`[Direction] ${getActiveSite().id}: site wants ${want ? "RTL" : "LTR"}, layout is ${I18nManager.isRTL ? "RTL" : "LTR"}${ok ? "" : " -> restarting once"}`);
    return ok;
  }

  /**
   * Restart once so the saved direction takes effect. Resolves (without
   * restarting) if we already tried for this direction, so a device that
   * refuses the change can't get stuck in a restart loop.
   */
  static async restartOnce(): Promise<void> {
    const want = LayoutDirection.wantRtl ? "rtl" : "ltr";
    try {
      if ((await AsyncStorage.getItem(StorageKeys.directionRestartTried)) === want) {
        console.warn(`[Direction] still not ${want} after a restart; carrying on without another restart`);
        return;
      }
      await AsyncStorage.setItem(StorageKeys.directionRestartTried, want);
      await reloadAppAsync("layout direction changed");
    } catch (err) {
      console.warn("[Direction] restart failed; carrying on", err);
    }
  }

  /** The direction is right: allow a restart again if the site's direction ever changes. */
  static async clearRestartFlag(): Promise<void> {
    try { await AsyncStorage.removeItem(StorageKeys.directionRestartTried); } catch { /* not important */ }
  }
}

/** True when the current layout is right-to-left. */
export const isRtl = (): boolean => I18nManager.isRTL;

/**
 * A11: props that stop D-pad focus at the end of a card row (the right edge
 * in LTR, the left edge in RTL), so the last card in a row doesn't jump to
 * the next row. Spread onto the card: {...endFocusStop(handle)}.
 */
export const endFocusStop = (handle: number | null | undefined): Record<string, number | undefined> =>
  ({ [I18nManager.isRTL ? "nextFocusLeft" : "nextFocusRight"]: handle ?? undefined });

/** Style that mirrors an arrow or chevron icon in RTL (A11.4). */
export const mirrorInRtl = (): { transform: { scaleX: number }[] } | undefined =>
  (I18nManager.isRTL ? { transform: [{ scaleX: -1 }] } : undefined);

/** Breadcrumb separator that points toward the end side: "›" in LTR, "‹" in RTL. */
export const crumbSeparator = (): string => (I18nManager.isRTL ? "‹" : "›");
