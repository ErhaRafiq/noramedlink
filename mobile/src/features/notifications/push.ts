import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { ApiClient } from "@/lib/api/client";
import { notificationsApi } from "./api";

export type PushStatus = "on" | "off" | "denied" | "unsupported";

export type EnableResult =
  | { kind: "on" }
  | { kind: "denied" }
  | { kind: "no-project" }
  | { kind: "unsupported" }
  | { kind: "failed"; message: string };

/**
 * Push notifications on this phone. The phone is registered for one person: switching it on records who, so another person
 * who signs in on the same phone does not inherit the first person's choice. Everything the screens need from the device
 * goes through this interface.
 */
export interface PushService {
  status(userId: number): Promise<PushStatus>;
  enable(api: ApiClient, userId: number): Promise<EnableResult>;
  disable(api: ApiClient, userId: number): Promise<void>;
  /** On open: if this person switched push on here, register the phone again (its token can change). */
  sync(api: ApiClient, userId: number): Promise<void>;
  /** On sign-out: stop pushes to this phone for the person signing out, but remember their choice. */
  release(api: ApiClient): Promise<void>;
}

const OWNER_KEY = "nora.push.owner";
const TOKEN_KEY = "nora.push.token";
const CHANNEL = "updates";
const platform = (): "android" | "ios" => (Platform.OS === "ios" ? "ios" : "android");
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

function projectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

async function currentToken(): Promise<string> {
  const id = projectId();
  if (!id) throw new Error("no-project");
  return (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
}

async function permission(ask: boolean): Promise<"granted" | "denied"> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return "granted";
  if (!ask || !current.canAskAgain) return "denied";
  return (await Notifications.requestPermissionsAsync()).granted ? "granted" : "denied";
}

export const devicePush: PushService = {
  async status(userId) {
    if (Platform.OS === "web") return "unsupported";
    try {
      const owner = await SecureStore.getItemAsync(OWNER_KEY);
      if (owner !== String(userId)) return "off";
      return (await permission(false)) === "granted" ? "on" : "denied";
    } catch {
      return "off";
    }
  },
  async enable(api, userId) {
    if (Platform.OS === "web") return { kind: "unsupported" };
    try {
      if ((await permission(true)) !== "granted") return { kind: "denied" };
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: "Updates",
          importance: AndroidImportance.HIGH,
        });
      }
      const token = await currentToken();
      await notificationsApi.registerDevice(api, token, platform());
      await SecureStore.setItemAsync(TOKEN_KEY, token, options);
      await SecureStore.setItemAsync(OWNER_KEY, String(userId), options);
      return { kind: "on" };
    } catch (error) {
      if (error instanceof Error && error.message === "no-project") return { kind: "no-project" };
      return {
        kind: "failed",
        message:
          "Push notifications could not be switched on. They need a development or installed build, not Expo Go, and a network connection.",
      };
    }
  },
  async disable(api, userId) {
    try {
      const token = await SecureStore.getItemAsync(TOKEN_KEY);
      if (token) await notificationsApi.removeDevice(api, token, platform());
    } finally {
      const owner = await SecureStore.getItemAsync(OWNER_KEY);
      if (owner === String(userId)) {
        await SecureStore.deleteItemAsync(OWNER_KEY);
        await SecureStore.deleteItemAsync(TOKEN_KEY);
      }
    }
  },
  async sync(api, userId) {
    try {
      if (Platform.OS === "web") return;
      if ((await SecureStore.getItemAsync(OWNER_KEY)) !== String(userId)) return;
      if ((await permission(false)) !== "granted") return;
      const token = await currentToken();
      await notificationsApi.registerDevice(api, token, platform());
      await SecureStore.setItemAsync(TOKEN_KEY, token, options);
    } catch {
      // not worth bothering the person: they can switch it off and on again in Notifications
    }
  },
  async release(api) {
    try {
      const token = await SecureStore.getItemAsync(TOKEN_KEY);
      if (token) await notificationsApi.removeDevice(api, token, platform());
    } catch {
      // signing out must never wait on this
    }
  },
};

/** For tests: remembers what it was asked and answers as told. */
export function fakePush(over: Partial<{ status: PushStatus; enable: EnableResult }> = {}) {
  const calls: string[] = [];
  let state: PushStatus = over.status ?? "off";
  const service: PushService & { calls: string[] } = {
    calls,
    async status() {
      return state;
    },
    async enable() {
      calls.push("enable");
      const result = over.enable ?? { kind: "on" as const };
      if (result.kind === "on") state = "on";
      return result;
    },
    async disable() {
      calls.push("disable");
      state = "off";
    },
    async sync(_api, userId) {
      calls.push(`sync:${userId}`);
    },
    async release() {
      calls.push("release");
    },
  };
  return service;
}
