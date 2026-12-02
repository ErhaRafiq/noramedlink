import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { deviceNotifier, NOTIFICATION_BODY, NOTIFICATION_TITLE, type ReminderData } from "./notifier";

jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(async () => "id-1"),
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DAILY: "daily", DATE: "date" },
}));

const mocked = Notifications as jest.Mocked<typeof Notifications>;
const data: ReminderData = { medicationId: 1, reminderId: 2, label: "Panadol 500 mg", time: "08:30", repeat: "once" };

beforeEach(() => jest.clearAllMocks());

describe("deviceNotifier", () => {
  describe("permission", () => {
    it("does not ask again when it is already granted", async () => {
      mocked.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true } as never);
      expect(await deviceNotifier.ensurePermission()).toBe("granted");
      expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
    });

    it("asks once, and reports what the person chose", async () => {
      mocked.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true } as never);
      mocked.requestPermissionsAsync.mockResolvedValue({ granted: false } as never);
      expect(await deviceNotifier.ensurePermission()).toBe("denied");
      mocked.requestPermissionsAsync.mockResolvedValue({ granted: true } as never);
      expect(await deviceNotifier.ensurePermission()).toBe("granted");
    });

    it("does not nag when the phone will not let the app ask again", async () => {
      mocked.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false } as never);
      expect(await deviceNotifier.ensurePermission()).toBe("denied");
      expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
    });

    it("reports denied, not a crash, when the phone's permission service fails", async () => {
      mocked.getPermissionsAsync.mockRejectedValue(new Error("boom"));
      expect(await deviceNotifier.ensurePermission()).toBe("denied");
    });
  });

  describe("scheduling", () => {
    it("rings once at the chosen moment, and the lock screen shows no medicine name", async () => {
      const when = new Date(2026, 11, 3, 8, 30);
      await deviceNotifier.schedule({ when, repeat: "once", data });
      const call = mocked.scheduleNotificationAsync.mock.calls[0][0];
      expect(call.trigger).toMatchObject({ type: "date", date: when });
      expect(call.content.title).toBe(NOTIFICATION_TITLE);
      expect(call.content.body).toBe(NOTIFICATION_BODY);
      expect(`${call.content.title} ${call.content.body}`).not.toMatch(/panadol|mg/i);
      expect(call.content.data).toEqual(data); // the name is only in the data, for the in-app list
    });

    it("repeats every day at the same time of day", async () => {
      await deviceNotifier.schedule({
        when: new Date(2026, 11, 3, 21, 5),
        repeat: "daily",
        data: { ...data, repeat: "daily" },
      });
      expect(mocked.scheduleNotificationAsync.mock.calls[0][0].trigger).toMatchObject({
        type: "daily",
        hour: 21,
        minute: 5,
      });
    });

    it("makes the Android channel before scheduling, and not on iOS", async () => {
      const original = Platform.OS;
      Platform.OS = "android";
      await deviceNotifier.schedule({ when: new Date(), repeat: "once", data });
      expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith(
        "medicine-reminders",
        expect.objectContaining({ importance: 4 }),
      );
      mocked.setNotificationChannelAsync.mockClear();
      Platform.OS = "ios";
      await deviceNotifier.schedule({ when: new Date(), repeat: "once", data });
      expect(mocked.setNotificationChannelAsync).not.toHaveBeenCalled();
      Platform.OS = original;
    });
  });

  describe("the list", () => {
    it("lists only this app's medicine reminders, and cancels by id", async () => {
      mocked.getAllScheduledNotificationsAsync.mockResolvedValue([
        { identifier: "a", content: { data } },
        { identifier: "b", content: { data: { something: "else" } } }, // another kind of notification: ignored
        { identifier: "c", content: { data: null } },
      ] as never);
      expect(await deviceNotifier.list()).toEqual([{ id: "a", data }]);
      await deviceNotifier.cancel("a");
      expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith("a");
    });
  });
});
