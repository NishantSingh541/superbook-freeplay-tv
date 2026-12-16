import * as Sentry from "@sentry/react-native";
import analytics from "@react-native-firebase/analytics";
import { getActiveSite } from "../sites";
import i18n from "../i18n";

/**
 * A10: tag every Sentry event and Firebase event with the site and app
 * language, so reports can be split per site. Only these two non-personal
 * values are added (no user id, email or device name).
 */
export class TelemetryHelper {
  static getTags(): { site: string; app_language: string } {
    return { site: getActiveSite().id, app_language: i18n.language || "en" };
  }

  static async init(): Promise<void> {
    const tags = TelemetryHelper.getTags();
    try {
      // Applied now and kept for when the Sentry DSN is set; harmless while Sentry is disabled.
      Sentry.setTag("site", tags.site);
      Sentry.setTag("app_language", tags.app_language);
    } catch {
      // Sentry not initialised: nothing to tag
    }
    try {
      // User properties ride along on every Firebase event, including automatic ones
      // (first_open, session_start, screen_view). Names must be <= 24 characters.
      await analytics().setUserProperties(tags);
      console.log(`[Telemetry] site=${tags.site} app_language=${tags.app_language}`);
    } catch {
      // Analytics unavailable (e.g. no Play Services): ignore
    }
  }
}
