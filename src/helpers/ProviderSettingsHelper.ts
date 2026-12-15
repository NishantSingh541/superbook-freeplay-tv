import AsyncStorage from "@react-native-async-storage/async-storage";
import { CachedData, ProviderSettings } from "./CachedData";
import { PlanSync } from "./PlanSync";
import { StorageKeys } from "./StorageKeys";

export class ProviderSettingsHelper {
  static async loadAll(): Promise<Record<string, ProviderSettings>> {
    try {
      const data = await AsyncStorage.getItem(StorageKeys.providerSettings());
      const settings = data ? (JSON.parse(data) as Record<string, ProviderSettings>) : {};
      CachedData.providerSettings = settings;
      return settings;
    } catch (error) {
      console.error("Error loading provider settings:", error);
      CachedData.providerSettings = {};
      return {};
    }
  }

  private static async persist(settings: Record<string, ProviderSettings>) {
    CachedData.providerSettings = settings;
    await AsyncStorage.setItem(StorageKeys.providerSettings(), JSON.stringify(settings));
  }

  static getLibraryEnabledSync(providerId: string): boolean {
    const entry = CachedData.providerSettings[providerId];
    if (!entry) return true;
    return entry.libraryEnabled !== false;
  }

  static async getLibraryEnabled(providerId: string): Promise<boolean> {
    if (Object.keys(CachedData.providerSettings).length === 0) {
      await this.loadAll();
    }
    return this.getLibraryEnabledSync(providerId);
  }

  static async setLibraryEnabled(providerId: string, enabled: boolean): Promise<void> {
    try {
      const settings = { ...CachedData.providerSettings };
      settings[providerId] = { ...(settings[providerId] || { libraryEnabled: true }), libraryEnabled: enabled };
      await this.persist(settings);
    } catch (error) {
      console.error(`Error setting library enabled for ${providerId}:`, error);
    }
  }

  static async clearSettings(providerId: string): Promise<void> {
    try {
      const settings = { ...CachedData.providerSettings };
      delete settings[providerId];
      await this.persist(settings);
    } catch (error) {
      console.error(`Error clearing settings for ${providerId}:`, error);
    }
  }

  static isAutoDownloadEnabled(providerId: string): boolean {
    return CachedData.providerId === providerId;
  }

  /**
   * Real, independent per-provider auto-download toggle — distinct from
   * isAutoDownloadEnabled() above, which is tied to the older single
   * "current plan" provider slot (getCurrentPlan) rather than a genuine
   * per-provider flag. Used by providers like CBN (getTodayLesson) that
   * have their own background auto-download job. Defaults to enabled.
   */
  static isCbnAutoDownloadEnabledSync(providerId: string): boolean {
    const entry = CachedData.providerSettings[providerId];
    if (!entry) return true;
    return entry.cbnAutoDownloadEnabled !== false;
  }

  static async isCbnAutoDownloadEnabled(providerId: string): Promise<boolean> {
    if (Object.keys(CachedData.providerSettings).length === 0) {
      await this.loadAll();
    }
    return this.isCbnAutoDownloadEnabledSync(providerId);
  }

  static async setCbnAutoDownloadEnabled(providerId: string, enabled: boolean): Promise<void> {
    try {
      const settings = { ...CachedData.providerSettings };
      settings[providerId] = { ...(settings[providerId] || { libraryEnabled: true }), cbnAutoDownloadEnabled: enabled };
      await this.persist(settings);
    } catch (error) {
      console.error(`Error setting CBN auto-download enabled for ${providerId}:`, error);
    }
  }

  static async setAutoDownloadEnabled(providerId: string, enabled: boolean): Promise<void> {
    if (enabled) {
      CachedData.providerId = providerId;
      await CachedData.setAsyncStorage(StorageKeys.providerId(), providerId);
      PlanSync.syncCurrentPlan();
    } else if (CachedData.providerId === providerId) {
      CachedData.providerId = null;
      CachedData.currentPlan = null;
      CachedData.messageFiles = [];
      await AsyncStorage.removeItem(StorageKeys.providerId());
      await AsyncStorage.removeItem(StorageKeys.currentPlan());
      await AsyncStorage.removeItem(StorageKeys.messageFiles());
    }
  }
}
