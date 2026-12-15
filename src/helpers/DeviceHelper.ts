import AsyncStorage from "@react-native-async-storage/async-storage";
import { StorageKeys } from "./StorageKeys";

export class DeviceHelper {

  public static async getDeviceId(): Promise<string> {
    let deviceId = await AsyncStorage.getItem(StorageKeys.deviceId);
    if (!deviceId) {
      deviceId = "fp_" + Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
      await AsyncStorage.setItem(StorageKeys.deviceId, deviceId);
    }
    return deviceId;
  }
}
