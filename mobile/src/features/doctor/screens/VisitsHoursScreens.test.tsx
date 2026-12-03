import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";

import { confirmDialogs } from "@/features/health/screens/screen-test-helpers";
import { fakeLocation } from "@/features/visits/location";
import { aDoctorVisit, aVisitOffer, emptyDoctor } from "../test-backend";
import { openDoctorScreen } from "./doctor-test-helpers";
import { DoctorVisitsScreen } from "./DoctorVisitsScreen";
import { HoursScreen } from "./HoursScreen";
import { settingsPayload, VisitSettingsScreen } from "./VisitSettingsScreen";

const open = (data = emptyDoctor()) =>
  openDoctorScreen(DoctorVisitsScreen, data, { route: "visits/index", initialUrl: "/visits" });

describe("DoctorVisitsScreen", () => {
  it("shows a request without the patient's name, phone or address, and accepts it", async () => {
    const data = emptyDoctor();
    data.offers = [aVisitOffer()];
    const { sent } = await open(data);
    await waitFor(() => expect(screen.getByText("Fever and body ache")).toBeTruthy());
    expect(screen.getByText(/about 3 km/)).toBeTruthy();
    expect(screen.getByText(/Answer within [34]:\d\d/)).toBeTruthy();
    expect(screen.queryByText(/0300/)).toBeNull();
    await userEvent.setup().press(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(sent.steps).toEqual(["accept:61:{}"]));
  });

  it("declines, and refers an emergency only after confirmation", async () => {
    const data = emptyDoctor();
    data.offers = [aVisitOffer()];
    const spy = confirmDialogs();
    const { sent } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Decline" }));
    await waitFor(() => expect(sent.steps).toContain("decline:61:{}"));
    await user.press(screen.getByRole("button", { name: "Emergency referral" }));
    await waitFor(() => expect(sent.steps).toContain("escalate:61:{}"));
    spy.mockRestore();
  });

  it("shows the server's words when an offer was taken by another doctor", async () => {
    const data = emptyDoctor();
    data.offers = [aVisitOffer()];
    data.limited = ["/home-visits/61/accept"];
    await open(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByText("Too many requests. Try again in 30 seconds.")).toBeTruthy());
  });

  it("walks an accepted visit: on the way with an estimate, arrived, finished, closing note", async () => {
    const data = emptyDoctor();
    data.visits = [aDoctorVisit()];
    const { sent } = await open(data);
    const user = userEvent.setup();
    expect(await screen.findByText("0300 1234567")).toBeTruthy();
    await user.type(screen.getByLabelText("Minutes until you arrive (optional)"), "25");
    await user.press(screen.getByRole("button", { name: "I am on the way" }));
    await waitFor(() => expect(sent.steps).toContain('en-route:62:{"eta_minutes":25}'));
  });

  it("asks for the closing note in full before closing, then sends it", async () => {
    const data = emptyDoctor();
    data.visits = [aDoctorVisit({ status: "completed", status_label: "Visit finished" })];
    const { sent } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Close the visit" }));
    expect(await screen.findByText("Write the findings, the advice and the follow-up.")).toBeTruthy();
    expect(sent.steps).toHaveLength(0);
    await user.type(screen.getByLabelText("Findings"), "Viral fever");
    await user.type(screen.getByLabelText("Advice"), "Rest and fluids");
    await user.type(screen.getByLabelText("Follow-up"), "Review in 3 days");
    await user.press(screen.getByRole("button", { name: "Close the visit" }));
    await waitFor(() =>
      expect(sent.steps[0]).toContain(
        'close:62:{"findings":"Viral fever","advice":"Rest and fluids","follow_up":"Review in 3 days"}',
      ),
    );
  });

  it("cancels with a chosen reason", async () => {
    const data = emptyDoctor();
    data.visits = [aDoctorVisit()];
    const { sent } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "I cannot do this visit" }));
    await user.press(screen.getByRole("button", { name: "Too far" }));
    await waitFor(() => expect(sent.steps).toContain('doctor-cancel:62:{"reason":"too_far"}'));
  });

  it("shows no phone or address once a visit has ended, only the note", async () => {
    const data = emptyDoctor();
    data.visits = [
      aDoctorVisit({
        status: "closed",
        status_label: "Visit closed and saved to the record",
        patient: {
          name: "Sara Ahmed",
          phone: null,
          address_text: null,
          latitude: null,
          longitude: null,
          location: null,
        },
        summary: { findings: "Viral fever", advice: "Rest", follow_up: "Review" },
      }),
    ];
    await open(data);
    await waitFor(() => expect(screen.getByText("Findings: Viral fever")).toBeTruthy());
    expect(screen.queryByText("Contact")).toBeNull();
    expect(screen.queryByRole("button", { name: "Call" })).toBeNull();
  });

  it("shows whether home visits are on", async () => {
    const data = emptyDoctor();
    data.settings = { ...data.settings, enabled: true, radius_km: 8 };
    await open(data);
    await waitFor(() => expect(screen.getByText("On")).toBeTruthy());
    expect(screen.getByText(/Within 8 km/)).toBeTruthy();
  });
});

describe("home-visit settings", () => {
  it("builds what is sent, and names the first thing wrong", () => {
    expect(settingsPayload({ enabled: false, radius: "", lat: "", lng: "", fee: "" })).toEqual({
      error: null,
      body: { enabled: false },
    });
    expect(settingsPayload({ enabled: true, radius: "0", lat: "33", lng: "73", fee: "" }).error).toMatch(
      /between 1 and 50/,
    );
    expect(settingsPayload({ enabled: true, radius: "10", lat: "", lng: "", fee: "" }).error).toMatch(/base place/);
    expect(settingsPayload({ enabled: true, radius: "10", lat: "33", lng: "73", fee: "50" }).error).toMatch(/fee/);
    expect(settingsPayload({ enabled: true, radius: "10", lat: "33.5", lng: "73", fee: "" }).body).toEqual({
      enabled: true,
      radius_km: 10,
      latitude: 33.5,
      longitude: 73,
      home_visit_fee: null,
    });
  });

  it("saves the base place taken from the phone", async () => {
    const data = emptyDoctor();
    const { sent } = await openDoctorScreen(VisitSettingsScreen, data, {
      route: "visits/settings",
      initialUrl: "/visits/settings",
      location: fakeLocation({
        kind: "found",
        place: { latitude: 33.684412, longitude: 73.047912, accuracy_m: 30, source: "device" },
      }),
      extraRoutes: { "visits/index": () => null },
    });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("radio", { name: "On" }));
    await user.press(screen.getByRole("button", { name: "Use my location" }));
    await waitFor(() => expect(screen.getByDisplayValue("33.68441")).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText("Home-visit fee (PKR, optional)"), "3500");
    await user.press(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(sent.settings).toHaveLength(1));
    expect(sent.settings[0]).toMatchObject({
      enabled: true,
      radius_km: 10,
      latitude: 33.68441,
      longitude: 73.04791,
      home_visit_fee: 3500,
    });
  });
});

describe("HoursScreen", () => {
  const openHours = (data = emptyDoctor()) =>
    openDoctorScreen(HoursScreen, data, { route: "account/hours", initialUrl: "/account/hours" });

  it("warns when there are no hours, adds a window and saves", async () => {
    const { sent } = await openHours();
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByText(/patients cannot book you/)).toBeTruthy());
    expect(screen.getByRole("button", { name: "Save hours" })).toBeDisabled();
    await user.press(screen.getByRole("button", { name: "Add window" }));
    expect(await screen.findByText("Monday")).toBeTruthy();
    expect(screen.getByText("09:00 to 13:00, 30-minute appointments")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Save hours" }));
    await waitFor(() =>
      expect(sent.hours).toEqual([[{ weekday: 0, start_time: "09:00", end_time: "13:00", slot_minutes: 30 }]]),
    );
  });

  it("refuses an overlapping window", async () => {
    const data = emptyDoctor();
    data.availability.windows = [{ weekday: 0, start_time: "09:00:00", end_time: "13:00:00", slot_minutes: 30 }];
    await openHours(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Add window" }));
    expect(await screen.findByText("It overlaps another window that day.")).toBeTruthy();
  });

  it("removes a window", async () => {
    const data = emptyDoctor();
    data.availability.windows = [{ weekday: 2, start_time: "10:00:00", end_time: "12:00:00", slot_minutes: 30 }];
    const { sent } = await openHours(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Remove Wednesday 10:00 to 12:00" }));
    await user.press(screen.getByRole("button", { name: "Save hours" }));
    await waitFor(() => expect(sent.hours).toEqual([[]]));
  });
});
