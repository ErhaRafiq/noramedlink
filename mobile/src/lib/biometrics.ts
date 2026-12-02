import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/** Fingerprint or face unlock for the app. Everything the session needs from the device goes through this interface. */
export interface Biometrics {
  /** The phone has the hardware and the person has set up a fingerprint or face (or a screen lock). */
  isAvailable(): Promise<boolean>;
  authenticate(reason: string): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  setEnabled(on: boolean): Promise<void>;
}

const KEY = "nora.biometric";

export const deviceBiometrics: Biometrics = {
  async isAvailable() {
    if (Platform.OS === "web") return false;
    try {
      return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
    } catch {
      return false;
    }
  },
  async authenticate(reason) {
    try {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: "Cancel" });
      return result.success;
    } catch {
      return false;
    }
  },
  async isEnabled() {
    if (Platform.OS === "web") return false;
    try {
      return (await SecureStore.getItemAsync(KEY)) === "1";
    } catch {
      return false;
    }
  },
  async setEnabled(on) {
    if (Platform.OS === "web") return;
    if (on)
      await SecureStore.setItemAsync(KEY, "1", { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    else await SecureStore.deleteItemAsync(KEY);
  },
};

/** For tests and for builds without biometrics. */
export function fakeBiometrics(
  options: { available?: boolean; enabled?: boolean; succeeds?: boolean } = {},
): Biometrics & { prompts: number } {
  let enabled = options.enabled ?? false;
  const fake = {
    prompts: 0,
    isAvailable: async () => options.available ?? true,
    authenticate: async () => {
      fake.prompts += 1;
      return options.succeeds ?? true;
    },
    isEnabled: async () => enabled,
    setEnabled: async (on: boolean) => {
      enabled = on;
    },
  };
  return fake;
}
