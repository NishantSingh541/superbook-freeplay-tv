import analytics from "@react-native-firebase/analytics";
import { CachedData } from "./CachedData";
import { TelemetryHelper } from "./TelemetryHelper";

export class Utilities {

  static async trackEvent(name: string, data?: any) {
    try {
      const props: Record<string, any> = data ? { ...data } : {};
      if (CachedData.activeProvider) props.provider = CachedData.activeProvider;
      Object.assign(props, TelemetryHelper.getTags()); // A10: site + app_language
      await analytics().logEvent(name, props);
    } catch {
      // Silently fail if analytics unavailable
    }
  }

}


