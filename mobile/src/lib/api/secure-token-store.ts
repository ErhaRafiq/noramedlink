import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { memoryTokenStore, type TokenStore } from "./token-store";

const ACCESS_KEY = "nora.access";
const REFRESH_KEY = "nora.refresh";

/**
 * Tokens go in the operating system's secure storage (iOS Keychain, Android Keystore), never in plain storage, and
 * only while the device is unlocked and never copied to another device or a backup.
 */
const nativeStore: TokenStore = {
  async read() {
    const [access, refresh] = await Promise.all([
      SecureStore.getItemAsync(ACCESS_KEY),
      SecureStore.getItemAsync(REFRESH_KEY),
    ]);
    return access && refresh ? { access, refresh } : null;
  },
  async write({ access, refresh }) {
    const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_KEY, access, options),
      SecureStore.setItemAsync(REFRESH_KEY, refresh, options),
    ]);
  },
  async clear() {
    await Promise.all([SecureStore.deleteItemAsync(ACCESS_KEY), SecureStore.deleteItemAsync(REFRESH_KEY)]);
  },
};

/**
 * The phone's keychain on iOS and Android. The web preview has no secure storage, so there the tokens live in memory
 * only (a page reload signs out): nothing is ever written to localStorage.
 */
export const secureTokenStore: TokenStore = Platform.OS === "web" ? memoryTokenStore() : nativeStore;
