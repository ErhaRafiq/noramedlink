import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";

import { confirmDialogs } from "@/features/health/screens/screen-test-helpers";
import { anOverviewAppointment, emptyDoctor } from "../test-backend";
import { openDoctorScreen } from "./doctor-test-helpers";
import { TodayScreen } from "./TodayScreen";

const HOUR = 3600_000;
const iso = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
const open = (data = emptyDoctor()) => openDoctorScreen(TodayScreen, data);

describe("TodayScreen", () => {
  it("separates upcoming appointments (soonest first) from earlier ones", async () => {
    const data = emptyDoctor();
    data.overview.appointments = [
      anOverviewAppointment({ id: 1, patientName: "Later Patient", date: iso(72) }),
      anOverviewAppointment({ id: 2, patientName: "Sooner Patient", date: iso(24) }),
      anOverviewAppointment({ id: 3, patientName: "Past Patient", date: iso(-72), status: "COMPLETED" }),
    ];
    await open(data);
    await waitFor(() => expect(screen.getByText("Upcoming")).toBeTruthy());
    expect(screen.getByText("Earlier")).toBeTruthy();
    const order = screen.getAllByLabelText(/Patient, /).map((n) => String(n.props.accessibilityLabel).split(",")[0]);
    expect(order).toEqual(["Sooner Patient", "Later Patient", "Past Patient"]);
    expect(screen.getByText("2 upcoming appointments")).toBeTruthy();
  });

  it("says when there is nothing booked", async () => {
    await open();
    await waitFor(() => expect(screen.getByText("No upcoming appointments")).toBeTruthy());
  });

  it("offers the record only when the patient has opened it with a code, and says how otherwise", async () => {
    const data = emptyDoctor();
    data.overview.appointments = [
      anOverviewAppointment({ id: 1, patientName: "Open Patient", hasDashboardAccess: true, accessExpiresAt: iso(1) }),
      anOverviewAppointment({ id: 2, patientName: "Closed Patient" }),
    ];
    await open(data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Open the record of Open Patient" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Open the record of Closed Patient" })).toBeNull();
    expect(screen.getByText(/ask them for their one-time code/)).toBeTruthy();
  });

  it("marks an appointment completed or no-show", async () => {
    const data = emptyDoctor();
    data.overview.appointments = [anOverviewAppointment()];
    const { sent } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Mark completed" }));
    await waitFor(() => expect(sent.status).toHaveLength(1));
    expect(sent.status[0]).toEqual({ id: 100, body: { status: "COMPLETED" } });
    await user.press(screen.getByRole("button", { name: "Mark no-show" }));
    await waitFor(() => expect(sent.status[1].body).toEqual({ status: "NO_SHOW" }));
  });

  it("cancels only after confirmation", async () => {
    const data = emptyDoctor();
    data.overview.appointments = [anOverviewAppointment()];
    const spy = confirmDialogs();
    const { sent } = await open(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(sent.status[0].body).toEqual({ status: "CANCELLED" }));
    expect(spy).toHaveBeenCalledWith(
      "Cancel this appointment?",
      expect.stringContaining("Sara Ahmed"),
      expect.any(Array),
    );
    spy.mockRestore();
  });

  it("adds a meeting link to an online visit, and refuses an address that is not a web link", async () => {
    const data = emptyDoctor();
    data.overview.appointments = [anOverviewAppointment({ mode: "online" })];
    const { sent } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Add meeting link" }));
    await user.type(screen.getByLabelText("Meeting link"), "not a link");
    await user.press(screen.getByRole("button", { name: "Save link" }));
    expect(await screen.findByText("Enter a link that starts with https://")).toBeTruthy();
    expect(sent.status).toHaveLength(0);
    await fireEvent.changeText(screen.getByLabelText("Meeting link"), "https://meet.example.com/abc");
    await user.press(screen.getByRole("button", { name: "Save link" }));
    await waitFor(() => expect(sent.status[0].body).toEqual({ meeting_url: "https://meet.example.com/abc" }));
  });

  it("opens the existing link", async () => {
    const spy = jest.spyOn(Linking, "openURL").mockResolvedValue();
    const data = emptyDoctor();
    data.overview.appointments = [anOverviewAppointment({ mode: "online", meetingUrl: "https://meet.example.com/x" })];
    await open(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Open link" }));
    expect(spy).toHaveBeenCalledWith("https://meet.example.com/x");
    spy.mockRestore();
  });

  it("shows the server's words when a change is refused", async () => {
    const data = emptyDoctor();
    data.overview.appointments = [anOverviewAppointment()];
    data.limited = ["/appointments/100"];
    await open(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Mark completed" }));
    await waitFor(() => expect(screen.getByText("Too many requests. Try again in 30 seconds.")).toBeTruthy());
  });

  it("offers a retry when the overview cannot be loaded", async () => {
    const data = emptyDoctor();
    data.failing = ["/doctor/overview"];
    await open(data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy());
  });
});
