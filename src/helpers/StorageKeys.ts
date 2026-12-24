import RNFS from "react-native-fs";
import { getActiveSite } from "../sites";

/**
 * A3: every AsyncStorage key the app uses, defined once.
 *
 * Site keys belong to one Superbook site (sign-in, membership, downloads...)
 * and are prefixed with the active site's id, e.g. "en-US:cbn_account_info".
 * Switching site later never reads or overwrites another site's data.
 *
 * Global keys belong to the device and are shared by every site.
 *
 * Nothing has shipped with the old unprefixed keys, so there is no migration.
 */
const siteKey = (name: string) => `${getActiveSite().id}:${name}`;

export const StorageKeys = {
  // ---- site keys ------------------------------------------------------
  /** Provider sign-in token. */
  providerAuth: (providerId: string) => siteKey(`provider_auth_${providerId}`),
  providerConnectionStates: () => siteKey("provider_connection_states"),
  providerSettings: () => siteKey("provider_settings"),
  /** Provider used for plan sync / auto-download. */
  providerId: () => siteKey("providerId"),
  pairingData: () => siteKey("pairingData"),
  currentPlan: () => siteKey("currentPlan"),
  messageFiles: () => siteKey("messageFiles"),
  membershipActive: () => siteKey("cbn_membership_active"),
  membershipLastCheck: () => siteKey("cbn_membership_last_check"),
  accountInfo: () => siteKey("cbn_account_info"),
  /** Signed-in user + group, used to keep each account's downloads apart. */
  lastIdentity: () => siteKey("cbn_last_identity"),
  downloadFailures: () => siteKey("cbn_download_failures"),
  /** Download list for one account on this site. */
  downloadIndex: (accountId: string) => siteKey(`downloadIndex_${accountId}`),
  /** Prefix shared by every account's download list on this site. */
  downloadIndexPrefix: () => siteKey("downloadIndex_"),
  /** Cached GET /info answer from the site (C1). */
  siteInfo: () => siteKey("site_info"),
  /** Last Today's Lesson answer per school type, for offline starts (UC-D-02). */
  todayLessons: () => siteKey("today_lessons"),

  // ---- global keys ----------------------------------------------------
  deviceId: "freeplay_deviceId",
  resolution: "resolution",
  storageBannerDismissed: "storage_banner_dismissed",
  cacheMigrationFlag: "cache_to_documents_migrated_v1",
  /** A8: direction ("rtl"/"ltr") we already restarted once for, so a failed switch can't loop. */
  directionRestartTried: "layout_direction_restart_tried"
} as const;

/** Folder that holds this site's downloaded videos: <DocumentDirectoryPath>/<site id>. */
export const getSiteDownloadDir = (): string => `${RNFS.DocumentDirectoryPath}/${getActiveSite().id}`;
