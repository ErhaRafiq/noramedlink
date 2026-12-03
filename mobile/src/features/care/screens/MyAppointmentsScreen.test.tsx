import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";

import { confirmDialogs } from "@/features/health/screens/screen-test-helpers";
import { anAppointment, emptyCare } from "../test-backend";
import { careCalls, openCareScreen } from "./care-test-helpers";
import { MyAppointmentsScreen } from "./MyAppointmentsScreen";

const HOUR = 3600_000;
const iso = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const open = (data = emptyCare()) =>
  openCareScreen(MyAppointmentsScreen, data, {
    route: "doctors/my-appointments/index",
    initialUrl: "/doctors/my-appointments",
  });

describe("MyAppointmentsScreen", () => {
  it("separates upcoming visits (soonest first) from earlier ones", async () => {
    const data = emptyCare();
    data.appointments = [
      anAppointment({ id: 1, doctor_name: "Dr. Later", date: iso(72) }),
      anAppointment({ id: 2, doctor_name: "Dr. Sooner", date: iso(24) }),
      anAppointment({ id: 3, doctor_name: "Dr. Past", date: iso(-72), status: "COMPLETED", reviewed: true }),
    ];
    await open(data);
    await waitFor(() => expect(screen.getByText("Upcoming")).toBeTruthy());
    expect(screen.getByText("Earlier")).toBeTruthy();
    const order = screen
      .getAllByLabelText(/^Dr\. (Later|Sooner|Past),/)
      .map((n) => String(n.props.accessibilityLabel).split(",")[0]);
    expect(order).toEqual(["Dr. Sooner", "Dr. Later", "Dr. Past"]);
  });

  it("invites booking when there is nothing yet", async () => {
    await open();
    await waitFor(() => expect(screen.getByText("No appointments yet")).toBeTruthy());
    await userEvent.setup().press(screen.getByRole("button", { name: "Find a doctor" }));
    await waitFor(() => expect(screen.getByText("DOCTORS-PAGE")).toBeTruthy());
  });

  describe("paying", () => {
    it("offers to pay a booked visit that has a fee", async () => {
      const data = emptyCare();
      data.appointments = [anAppointment()];
      await open(data);
      await userEvent.setup().press(await screen.findByRole("button", { name: "Pay PKR 2,500" }));
      await waitFor(() => expect(screen.getByText("PAY-PAGE")).toBeTruthy());
    });

    it("shows a paid visit as paid with the amount, and offers no payment", async () => {
      const data = emptyCare();
      data.appointments = [anAppointment({ payment_status: "PAID" })];
      await open(data);
      await waitFor(() => expect(screen.getByText("Paid · PKR 2,500")).toBeTruthy());
      expect(screen.queryByRole("button", { name: /^Pay / })).toBeNull();
    });

    it("says when the doctor has not set a fee", async () => {
      const data = emptyCare();
      data.appointments = [anAppointment({ consultation_fee: null })];
      await open(data);
      await waitFor(() => expect(screen.getByText("Payment: the doctor has not set a fee yet.")).toBeTruthy());
    });
  });

  describe("an online visit", () => {
    const online = (over = {}) => anAppointment({ mode: "online", ...over });

    it("says the doctor has not added the link yet", async () => {
      const data = emptyCare();
      data.appointments = [online()];
      await open(data);
      await waitFor(() => expect(screen.getByText(/The doctor has not added the meeting link yet/)).toBeTruthy());
      expect(screen.queryByRole("button", { name: "Join the online visit" })).toBeNull();
    });

    it("says when the Join button will appear, and shows no link (the server holds it back)", async () => {
      const data = emptyCare();
      data.appointments = [online({ has_meeting_link: true, meeting_url: null })];
      await open(data);
      await waitFor(() => expect(screen.getByText(/The Join button appears 15 minutes before the start/)).toBeTruthy());
      expect(screen.queryByRole("button", { name: "Join the online visit" })).toBeNull();
    });

    it("joins when the server has sent the link", async () => {
      const open$ = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
      const data = emptyCare();
      data.appointments = [
        online({ date: iso(0.1), has_meeting_link: true, meeting_url: "https://meet.example.com/room" }),
      ];
      await open(data);
      await userEvent.setup().press(await screen.findByRole("button", { name: "Join the online visit" }));
      expect(open$).toHaveBeenCalledWith("https://meet.example.com/room");
      open$.mockRestore();
    });

    it("says so when the link cannot be opened", async () => {
      const open$ = jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no app"));
      const data = emptyCare();
      data.appointments = [
        online({ date: iso(0.1), has_meeting_link: true, meeting_url: "https://meet.example.com/room" }),
      ];
      await open(data);
      await userEvent.setup().press(await screen.findByRole("button", { name: "Join the online visit" }));
      await waitFor(() => expect(screen.getByText(/meeting link could not be opened/)).toBeTruthy());
      open$.mockRestore();
    });

    it("offers no join for a visit in the clinic", async () => {
      const data = emptyCare();
      data.appointments = [anAppointment()];
      await open(data);
      await screen.findByText("Dr. Ayesha Khan");
      expect(screen.queryByText(/meeting link/)).toBeNull();
    });
  });

  describe("cancelling and moving", () => {
    it("asks before cancelling, then cancels and shows it as cancelled", async () => {
      const dialog = confirmDialogs();
      const data = emptyCare();
      data.appointments = [anAppointment({ id: 5 })];
      const { backend } = await open(data);
      await userEvent.setup().press(await screen.findByRole("button", { name: "Cancel" }));
      expect(dialog).toHaveBeenCalledWith(
        "Cancel this appointment?",
        expect.stringContaining("opens up for other patients"),
        expect.any(Array),
      );
      await waitFor(() => expect(careCalls(backend, "PUT", "/appointments/5")).toHaveLength(1));
      expect(careCalls(backend, "PUT", "/appointments/5")[0].body).toEqual({ status: "CANCELLED" });
      await waitFor(() => expect(screen.getAllByText("Cancelled").length).toBeGreaterThan(0));
      expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull(); // nothing more to do on it
      dialog.mockRestore();
    });

    it("opens the screen to choose a new time", async () => {
      const data = emptyCare();
      data.appointments = [anAppointment({ id: 6 })];
      await open(data);
      await userEvent.setup().press(await screen.findByRole("button", { name: "Reschedule" }));
      await waitFor(() => expect(screen.getByText("MOVE-PAGE")).toBeTruthy());
    });

    it("offers neither for a visit that has already started or finished", async () => {
      const data = emptyCare();
      data.appointments = [
        anAppointment({ date: iso(-1) }),
        anAppointment({ id: 101, status: "COMPLETED", reviewed: true, date: iso(-30) }),
      ];
      await open(data);
      await screen.findAllByText("Dr. Ayesha Khan");
      expect(screen.queryByRole("button", { name: "Reschedule" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    });
  });

  describe("rating", () => {
    it("asks for a rating once for a completed visit", async () => {
      const data = emptyCare();
      data.appointments = [anAppointment({ status: "COMPLETED", date: iso(-48) })];
      await open(data);
      await userEvent.setup().press(await screen.findByRole("button", { name: "Rate this visit" }));
      await waitFor(() => expect(screen.getByText("RATE-PAGE")).toBeTruthy());
    });

    it("thanks the person once it has been rated, and offers no second rating", async () => {
      const data = emptyCare();
      data.appointments = [anAppointment({ status: "COMPLETED", reviewed: true, date: iso(-48) })];
      await open(data);
      await waitFor(() => expect(screen.getByText("Thanks for rating this visit.")).toBeTruthy());
      expect(screen.queryByRole("button", { name: "Rate this visit" })).toBeNull();
    });
  });

  it("shows every appointment, fetching the later pages by itself, with the soonest upcoming visit first", async () => {
    const data = emptyCare();
    // The server lists newest first, 20 at a time: the soonest visit (N01) is on the second page.
    data.appointments = Array.from({ length: 25 }, (_, i) =>
      anAppointment({ id: i + 1, doctor_name: `Dr. N${String(i + 1).padStart(2, "0")}`, date: iso(24 + i) }),
    );
    const { backend } = await open(data);
    await waitFor(() => expect(screen.getByText("Dr. N01")).toBeTruthy());
    expect(screen.getByText("Dr. N25")).toBeTruthy();
    const order = screen.getAllByLabelText(/^Dr\. N\d\d,/).map((n) => String(n.props.accessibilityLabel).split(",")[0]);
    expect(order[0]).toBe("Dr. N01");
    expect(order[24]).toBe("Dr. N25");
    expect(careCalls(backend, "GET", "/appointments").length).toBe(2);
  });

  it("shows the server's problem with a retry", async () => {
    const data = emptyCare();
    data.failing = ["/appointments"];
    await open(data);
    await waitFor(() => expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy(), { timeout: 8000 });
  });

  it("draws earlier appointments 20 at a time", async () => {
    const data = emptyCare();
    data.appointments = Array.from({ length: 25 }, (_, i) =>
      anAppointment({
        id: i + 1,
        doctor_name: `Dr. Past ${i + 1}`,
        date: iso(-24 * (i + 1)),
        status: "COMPLETED",
        reviewed: true,
      }),
    );
    await open(data);
    await waitFor(() => expect(screen.getByText("Earlier")).toBeTruthy());
    expect(screen.getAllByLabelText(/^Dr\. Past \d+,/)).toHaveLength(20);
    await userEvent.setup().press(screen.getByRole("button", { name: "Show earlier appointments (5 more)" }));
    await waitFor(() => expect(screen.getAllByLabelText(/^Dr\. Past \d+,/)).toHaveLength(25));
  });
});
