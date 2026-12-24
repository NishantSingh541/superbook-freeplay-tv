import { useEffect, useState } from "react";
import { Navigator } from "./src/navigation/Navigator";

import { EnvironmentHelper } from "./src/helpers/EnvironmentHelper";
// Points the CBN provider at the active site (src/sites) before anything makes a request.
import "./src/providers";
import { LogBox, AppState } from "react-native";
import { ErrorHelper } from "./src/helpers/ErrorHelper";
import { PlanSync } from "./src/helpers/PlanSync";
import { CbnAutoDownload } from "./src/helpers/CbnAutoDownload";
import { MembershipHelper } from "./src/helpers/MembershipHelper";
import * as Updates from "expo-updates";
import * as Sentry from "@sentry/react-native";
import branding from "./branding.json";
import "./src/i18n";
import { TelemetryHelper } from "./src/helpers/TelemetryHelper";
import { SiteInfo } from "./src/helpers/SiteInfo";
import { LayoutDirection } from "./src/helpers/LayoutDirection";

const PLAN_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
// More frequent than PlanSync — CBN's schedule can change daily, and we
// want new upcoming entries picked up for background download promptly,
// not left waiting up to 6 hours.
const CBN_AUTO_DOWNLOAD_INTERVAL_MS = 10 * 60 * 1000;
// Random offset applied to every cycle (see scheduleCbnAutoDownload below).
// Devices that happen to launch around the same wall-clock time (e.g. a
// room full of TVs powered on together before a service) would otherwise
// stay synchronized on the same fixed cadence indefinitely, producing
// periodic request bursts against the backend instead of smooth, spread-out
// load. A random +/- offset each cycle decorrelates devices from each
// other over time without meaningfully changing how often any single
// device checks in.
const CBN_AUTO_DOWNLOAD_JITTER_MS = 90 * 1000;
// UC-D-03: how often to check whether a daily membership check is actually
// due (MembershipHelper.checkIfDue only makes a real network call once the
// last check is 24+ hours old — this interval just controls how often we
// glance at the clock, not how often we hit the backend).
const MEMBERSHIP_CHECK_POLL_MS = 5 * 60 * 1000; // every 5 minutes

// Empty sentry.dsn in branding.json = Sentry fully disabled (no events, no replay).
const SENTRY_DSN: string = (branding as any).sentry?.dsn || "";

Sentry.init({
  dsn: SENTRY_DSN || undefined,
  enabled: SENTRY_DSN.length > 0,

  // Adds more context data to events (IP address, cookies, user, etc.)
  // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: false, // children's app: no IP/user data

  // Enable Logs
  enableLogs: true,

  // Configure Session Replay
  replaysSessionSampleRate: 0, // replay off until CBN decides
  replaysOnErrorSampleRate: 0,
  integrations: []

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

EnvironmentHelper.init();
// A8: layout direction from the site (not the TV language), before anything renders.
const directionOkAtStart = LayoutDirection.apply();
// A10: site and language tags on Sentry and Firebase events.
TelemetryHelper.init();

const checkForUpdates = async () => {
  // Disabled: this fork shares ChurchApps' original EAS projectId/updatesUrl,
  // so any update THEY publish would be silently pulled into this app too,
  // overwriting all local customizations at runtime with zero warning.
  // Re-enable only after pointing branding.json's eas.projectId/updatesUrl
  // at our own EAS project.
  return;
};

const App = () => {
  LogBox.ignoreLogs(["new NativeEventEmitter"]);
  // Wrong direction: show nothing for the moment the one-time restart takes.
  const [directionOk, setDirectionOk] = useState(directionOkAtStart);
  useEffect(() => {
    if (directionOk) { LayoutDirection.clearRestartFlag(); return; }
    // Resolves only if the restart didn't happen (already tried, or it failed): show the app anyway.
    LayoutDirection.restartOnce().then(() => setDirectionOk(true));
  }, []);

  useEffect(() => {
    ErrorHelper.init();
    // C1: cached category IDs right away, then refresh them from the site's /info.
    SiteInfo.load();
    checkForUpdates();
    const planSyncInterval = setInterval(() => { PlanSync.syncCurrentPlan(); }, PLAN_SYNC_INTERVAL_MS);

    // UC-D-03: load whatever status was last saved immediately (fast,
    // local-only), so Browse/download gating has a real answer from the
    // moment the app opens rather than defaulting to "active" until the
    // first network check completes. Then check hourly whether a fresh
    // check is actually due.
    MembershipHelper.loadCachedStatus().then(() => MembershipHelper.checkStatus("cbn"));
    const membershipInterval = setInterval(() => { MembershipHelper.checkIfDue("cbn"); }, MEMBERSHIP_CHECK_POLL_MS);
    const appStateSub = AppState.addEventListener("change", state => {
      if (state === "active") {
        MembershipHelper.checkStatus("cbn");
        // Pick up school types renamed, added or hidden while the app sat in the background.
        SiteInfo.refresh();
      }
    });

    // Self-rescheduling setTimeout instead of a fixed setInterval, so a
    // fresh random jitter is computed every cycle rather than the offset
    // being fixed once at mount time.
    let cbnAutoDownloadTimeout: ReturnType<typeof setTimeout> | undefined;
    const scheduleCbnAutoDownload = () => {
      const jitter = Math.floor(Math.random() * (2 * CBN_AUTO_DOWNLOAD_JITTER_MS + 1)) - CBN_AUTO_DOWNLOAD_JITTER_MS;
      const delay = Math.max(0, CBN_AUTO_DOWNLOAD_INTERVAL_MS + jitter);
      cbnAutoDownloadTimeout = setTimeout(() => {
        CbnAutoDownload.run();
        scheduleCbnAutoDownload();
      }, delay);
    };
    scheduleCbnAutoDownload();

    // Also run once shortly after launch, rather than waiting a full interval.
    CbnAutoDownload.run();
    return () => {
      clearInterval(planSyncInterval);
      clearInterval(membershipInterval);
      appStateSub.remove();
      if (cbnAutoDownloadTimeout) clearTimeout(cbnAutoDownloadTimeout);
    };
  }, []);

  if (!directionOk) return null;
  return <Navigator />;

};
export default Sentry.wrap(App);
