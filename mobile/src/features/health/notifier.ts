import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";

import type { ReminderRepeat } from "./reminders";

/** What the app keeps with each phone reminder: enough to show it in a list and to cancel it. */
export type ReminderData = {
  medicationId: number;
  reminderId: number;
  label: string;
  time: string;
  repeat: ReminderRepeat;
};

export type ScheduledReminder = { id: string; data: ReminderData };

export type Permission = "granted" | "denied";

/** Reminders that ring on this phone. Everything the screens need from the device goes through this interface. */
export interface ReminderNotifier {
  ensurePermission(): Promise<Permission>;
  schedule(input: { when: Date; repeat: ReminderRepeat; data: ReminderData }): Promise<string>;
  list(): Promise<ScheduledReminder[]>;
  cancel(id: string): Promise<void>;
}

const CHANNEL = "medicine-reminders";

/**
 * The text shown on the lock screen is generic on purpose: a medicine's name is health information, and a lock screen can
 * be read by anyone nearby. The name is kept in `data` for the in-app list, which is not shown on the lock screen.
 */
export const NOTIFICATION_TITLE = "Time for your medicine";
export const NOTIFICATION_BODY = "Open Nora MedLink to see which one.";

function isReminderData(value: unknown): value is ReminderData {
  const data = value as Partial<ReminderData> | null;
  return (
    !!data &&
    typeof data.reminderId === "number" &&
    typeof data.medicationId === "number" &&
    typeof data.label === "string"
  );
}

export const deviceNotifier: ReminderNotifier = {
  async ensurePermission() {
    if (Platform.OS === "web") return "denied";
    try {
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return "granted";
      if (!current.canAskAgain) return "denied";
      return (await Notifications.requestPermissionsAsync()).granted ? "granted" : "denied";
    } catch {
      return "denied";
    }
  },
  async schedule({ when, repeat, data }) {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: "Medicine reminders",
        importance: AndroidImportance.HIGH,
      });
    }
    const trigger: Notifications.NotificationTriggerInput =
      repeat === "daily"
        ? {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: when.getHours(),
            minute: when.getMinutes(),
            channelId: CHANNEL,
          }
        : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL };
    return Notifications.scheduleNotificationAsync({
      content: { title: NOTIFICATION_TITLE, body: NOTIFICATION_BODY, data, sound: true },
      trigger,
    });
  },
  async list() {
    if (Platform.OS === "web") return [];
    const all = await Notifications.getAllScheduledNotificationsAsync();
    return all
      .filter((item) => isReminderData(item.content.data))
      .map((item) => ({ id: item.identifier, data: item.content.data as unknown as ReminderData }));
  },
  async cancel(id) {
    await Notifications.cancelScheduledNotificationAsync(id);
  },
};

/** For tests: remembers what was scheduled, and can refuse permission. */
export function fakeNotifier(
  options: { permission?: Permission } = {},
): ReminderNotifier & { scheduled: Map<string, { when: Date; repeat: ReminderRepeat; data: ReminderData }> } {
  const scheduled = new Map<string, { when: Date; repeat: ReminderRepeat; data: ReminderData }>();
  let next = 1;
  return {
    scheduled,
    ensurePermission: async () => options.permission ?? "granted",
    schedule: async (input) => {
      const id = `n${next++}`;
      scheduled.set(id, input);
      return id;
    },
    list: async () => [...scheduled.entries()].map(([id, item]) => ({ id, data: item.data })),
    cancel: async (id) => {
      scheduled.delete(id);
    },
  };
}
