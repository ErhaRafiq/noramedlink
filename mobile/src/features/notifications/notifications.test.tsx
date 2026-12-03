import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";

import { openPatientScreen, stub } from "@/features/health/screens/screen-test-helpers";
import { emptyData } from "@/features/health/test-backend";
import { NotificationsBell } from "./Bell";
import { fakeEvents, parseTap } from "./events";
import { NotificationsScreen } from "./NotificationsScreen";
import { PushRouter } from "./PushRouter";
import { fakePush } from "./push";
import { routeFor } from "./route";
import { aNotification, emptyNotifications, notificationRoutes, type NotificationData } from "./test-backend";

const routes = {
  "doctors/my-appointments/index": stub("APPOINTMENTS-PAGE"),
  "doctors/payments/index": stub("PAYMENTS-PAGE"),
  "health/prescriptions": stub("PRESCRIPTIONS-PAGE"),
  "health/medicines": stub("MEDICINES-PAGE"),
  notifications: stub("NOTIFICATIONS-PAGE"),
};

async function open(
  Screen: React.ComponentType,
  data: NotificationData = emptyNotifications(),
  options: Parameters<typeof openPatientScreen>[2] = {},
) {
  const r = notificationRoutes(data);
  const backend = await openPatientScreen(Screen, emptyData(), { extra: r.extra, extraRoutes: routes, ...options });
  return { backend, ...r };
}

describe("routeFor", () => {
  it.each([
    ["appointment_reminder", "patient", "/doctors/my-appointments"],
    ["review_received", "patient", "/doctors/my-appointments"],
    ["home_visit_accepted", "patient", "/doctors/home-visits"],
    ["payment_received", "patient", "/doctors/payments"],
    ["prescription_added", "patient", "/health/prescriptions"],
    ["access_opened", "patient", "/health/record"],
    ["record_changed", "patient", "/health/record"],
    ["account_password", "patient", "/account"],
    ["appointment_confirmed", "doctor", "/(doctor)"],
    ["payment_received", "doctor", "/(doctor)"],
    ["home_visit_offer", "doctor", "/visits"],
    ["doctor_approved", "doctor", "/account"],
  ] as const)("%s for a %s leads to %s", (kind, role, to) => {
    expect(routeFor(kind, role)).toBe(to);
  });
  it("has nothing better than the list for what it does not know", () => {
    expect(routeFor("something_new", "patient")).toBeNull();
    expect(routeFor("admin_doctor_review", "doctor")).toBeNull();
    expect(routeFor("prescription_added", "doctor")).toBeNull();
  });
});

describe("parseTap", () => {
  it("reads a server notification and a phone reminder, and ignores anything else", () => {
    expect(parseTap({ id: 7, kind: "payment_received" }, "k1")).toEqual({
      kind: "payment_received",
      id: 7,
      reminder: false,
      key: "k1",
    });
    expect(parseTap({ reminderId: 3, medicationId: 1, label: "x" }, "k2")).toMatchObject({
      reminder: true,
      kind: null,
    });
    expect(parseTap({ id: "7", kind: 5 }, "k3")).toMatchObject({ id: null, kind: null });
    expect(parseTap(null, "k4")).toMatchObject({ id: null, kind: null, reminder: false });
  });
});

describe("NotificationsScreen", () => {
  it("lists notifications newest first, marking the unread ones", async () => {
    const data = emptyNotifications();
    data.items = [
      aNotification({ id: 2, title: "Payment received", kind: "payment_received", read: true }),
      aNotification({ id: 1 }),
    ];
    await open(NotificationsScreen, data);
    await waitFor(() => expect(screen.getByText("Appointment confirmed")).toBeTruthy());
    expect(screen.getByText("Payment received")).toBeTruthy();
    expect(screen.getAllByText("New")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: "Unread (1)" })).toBeTruthy();
  });

  it("opens what it is about and marks it read", async () => {
    const data = emptyNotifications();
    data.items = [aNotification()];
    const { sent } = await open(NotificationsScreen, data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Open: Appointment confirmed" }));
    await waitFor(() => expect(screen.getByText("APPOINTMENTS-PAGE")).toBeTruthy());
    expect(sent.read).toEqual([1]);
  });

  it("marks one read, marks all read, and removes one", async () => {
    const data = emptyNotifications();
    data.items = [aNotification({ id: 1 }), aNotification({ id: 2, title: "Second one" })];
    const { sent } = await open(NotificationsScreen, data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Mark as read: Appointment confirmed" }));
    await waitFor(() => expect(sent.read).toEqual([1]));
    await user.press(screen.getByRole("button", { name: "Remove: Second one" }));
    await waitFor(() => expect(sent.removed).toEqual([2]));
    await waitFor(() => expect(screen.queryByText("Second one")).toBeNull());
  });

  it("marks everything read at once", async () => {
    const data = emptyNotifications();
    data.items = [aNotification({ id: 1 }), aNotification({ id: 2 })];
    const { sent } = await open(NotificationsScreen, data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(sent.readAll).toBe(1));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Mark all as read" })).toBeNull());
  });

  it("shows only the unread ones when asked", async () => {
    const data = emptyNotifications();
    data.items = [
      aNotification({ id: 1, title: "Unread one" }),
      aNotification({ id: 2, title: "Old one", read: true }),
    ];
    await open(NotificationsScreen, data);
    await userEvent.setup().press(await screen.findByRole("radio", { name: "Unread (1)" }));
    await waitFor(() => expect(screen.queryByText("Old one")).toBeNull());
    expect(screen.getByText("Unread one")).toBeTruthy();
  });

  it("pages: 20 at a time, then Show more", async () => {
    const data = emptyNotifications();
    data.items = Array.from({ length: 25 }, (_, i) => aNotification({ id: i + 1, title: `Item ${i + 1}`, read: true }));
    await open(NotificationsScreen, data);
    await waitFor(() => expect(screen.getByText("Item 1")).toBeTruthy());
    expect(screen.queryByText("Item 25")).toBeNull();
    await userEvent.setup().press(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getByText("Item 25")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("says when there is nothing, and offers a retry on failure", async () => {
    await open(NotificationsScreen);
    await waitFor(() => expect(screen.getByText("No notifications yet")).toBeTruthy());
  });

  it("offers a retry when the list cannot be loaded", async () => {
    const data = emptyNotifications();
    data.failing = ["/notifications"];
    await open(NotificationsScreen, data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy());
  });

  it("shows the server's words when a change is refused", async () => {
    const data = emptyNotifications();
    data.items = [aNotification()];
    data.limited = ["/notifications/1/read"];
    await open(NotificationsScreen, data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Mark as read: Appointment confirmed" }));
    await waitFor(() => expect(screen.getByText("Too many requests. Try again in 30 seconds.")).toBeTruthy());
  });
});

describe("push card", () => {
  it("offers to turn push on, and says it is on afterwards", async () => {
    const push = fakePush();
    await open(NotificationsScreen, emptyNotifications(), { push });
    const user = userEvent.setup();
    expect(await screen.findByText(/only says that something happened/)).toBeTruthy();
    await user.press(await screen.findByRole("button", { name: "Turn on push notifications" }));
    await waitFor(() => expect(screen.getByText("Push notifications are on for this phone.")).toBeTruthy());
    expect(push.calls).toContain("enable");
    await user.press(screen.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Turn on push notifications" })).toBeTruthy());
    expect(push.calls).toContain("disable");
  });

  it("explains a refused permission and opens the phone's settings", async () => {
    const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    await open(NotificationsScreen, emptyNotifications(), { push: fakePush({ status: "denied" }) });
    expect(await screen.findByText(/blocked for this app/)).toBeTruthy();
    await userEvent.setup().press(screen.getByRole("button", { name: "Open settings" }));
    expect(settings).toHaveBeenCalled();
    settings.mockRestore();
  });

  it("says plainly when the build is not linked to the Expo project", async () => {
    await open(NotificationsScreen, emptyNotifications(), { push: fakePush({ enable: { kind: "no-project" } }) });
    await userEvent.setup().press(await screen.findByRole("button", { name: "Turn on push notifications" }));
    await waitFor(() => expect(screen.getByText(/eas init/)).toBeTruthy());
  });

  it("says plainly when the phone could not be registered", async () => {
    await open(NotificationsScreen, emptyNotifications(), {
      push: fakePush({ enable: { kind: "failed", message: "Push notifications could not be switched on." } }),
    });
    await userEvent.setup().press(await screen.findByRole("button", { name: "Turn on push notifications" }));
    await waitFor(() => expect(screen.getByText("Push notifications could not be switched on.")).toBeTruthy());
  });
});

describe("NotificationsBell", () => {
  it("shows how many are unread", async () => {
    const data = emptyNotifications();
    data.items = [aNotification({ id: 1 }), aNotification({ id: 2 })];
    await open(NotificationsBell, data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications, 2 unread" })).toBeTruthy());
  });
  it("shows no number when there is nothing unread, and opens the list", async () => {
    await open(NotificationsBell);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Notifications" }));
    await waitFor(() => expect(screen.getByText("NOTIFICATIONS-PAGE")).toBeTruthy());
  });
});

describe("PushRouter", () => {
  const withRouter = () =>
    function Screen() {
      return <PushRouter />;
    };

  it("opens the right screen when a notification is tapped, marks it read, and acts on a tap once", async () => {
    const events = fakeEvents();
    const { sent } = await open(withRouter(), emptyNotifications(), { events });
    await waitFor(() => expect(events).toBeTruthy());
    events.tap({ kind: "prescription_added", id: 9, reminder: false, key: "n1" });
    await waitFor(() => expect(screen.getByText("PRESCRIPTIONS-PAGE")).toBeTruthy());
    expect(sent.read).toEqual([9]);
    events.tap({ kind: "prescription_added", id: 9, reminder: false, key: "n1" });
    expect(sent.read).toEqual([9]);
  });

  it("opens the list for a notification it does not know", async () => {
    const events = fakeEvents();
    await open(withRouter(), emptyNotifications(), { events });
    events.tap({ kind: "something_new", id: 3, reminder: false, key: "n2" });
    await waitFor(() => expect(screen.getByText("NOTIFICATIONS-PAGE")).toBeTruthy());
  });

  it("opens the medicines for a tapped phone reminder", async () => {
    const events = fakeEvents();
    await open(withRouter(), emptyNotifications(), { events });
    events.tap({ kind: null, id: null, reminder: true, key: "r1" });
    await waitFor(() => expect(screen.getByText("MEDICINES-PAGE")).toBeTruthy());
  });

  it("follows the tap that opened the app from closed", async () => {
    const events = fakeEvents();
    events.openedWith({ kind: "payment_received", id: 4, reminder: false, key: "cold" });
    await open(withRouter(), emptyNotifications(), { events });
    await waitFor(() => expect(screen.getByText("PAYMENTS-PAGE")).toBeTruthy());
  });

  it("registers the phone again for the signed-in person", async () => {
    const push = fakePush();
    await open(withRouter(), emptyNotifications(), { push });
    await waitFor(() => expect(push.calls.some((c) => c.startsWith("sync:"))).toBe(true));
  });
});
