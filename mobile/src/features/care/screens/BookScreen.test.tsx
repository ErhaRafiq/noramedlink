import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";

import { aDoctor, emptyCare, slotsFor } from "../test-backend";
import { clinicTime } from "../time";
import { BookScreen } from "./BookScreen";
import { careCalls, openCareScreen } from "./care-test-helpers";

async function open(over = {}, data = emptyCare()) {
  data.doctors = [aDoctor(over)];
  const opened = await openCareScreen(BookScreen, data, { route: "doctors/[id]/book", initialUrl: "/doctors/10/book" });
  await screen.findByText("1. Type of visit");
  return { ...opened, data, user: userEvent.setup(), firstSlot: slotsFor(data, 10).days[0].slots[0].start };
}

describe("BookScreen", () => {
  it("offers only the types of visit the doctor gives", async () => {
    await open({ consultation_modes: ["in_clinic", "online"] });
    expect(screen.getByRole("button", { name: "In clinic" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Online" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Home visit" })).toBeNull();
  });

  it("cannot confirm before a time is chosen, and says so", async () => {
    await open();
    await screen.findAllByRole("button", { name: "09:00" });
    expect(screen.getByRole("button", { name: "Confirm booking" })).toBeDisabled();
    expect(screen.getByText("Choose a time to continue.")).toBeTruthy();
  });

  it("shows times in clinic time, only for days that have a free time", async () => {
    await open();
    const times = await screen.findAllByRole("button", { name: /^\d\d:\d\d$/ });
    expect(times.map((t) => t.props.accessibilityLabel)).toEqual(["09:00", "09:30", "10:00"]);
    expect(screen.getByText(/\(PKT\)/)).toBeTruthy();
  });

  it("books the chosen time and type of visit, with the reason, and confirms it in words", async () => {
    const { user, backend, firstSlot } = await open();
    await user.press(await screen.findByRole("button", { name: "Online" }));
    await user.press((await screen.findAllByRole("button", { name: "09:30" }))[0]);
    await fireEvent.changeText(screen.getByLabelText("Reason for the visit"), "  Chest tightness on stairs ");
    expect(screen.getByLabelText("Your booking")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() => expect(careCalls(backend, "POST", "/appointments")).toHaveLength(1));
    const sent = careCalls(backend, "POST", "/appointments")[0].body as {
      doctor_id: number;
      date: string;
      mode: string;
      reason: string;
    };
    expect(sent).toEqual({
      doctor_id: 10,
      date: new Date(new Date(firstSlot).getTime() + 30 * 60_000).toISOString(),
      mode: "online",
      reason: "Chest tightness on stairs",
    });
    await waitFor(() => expect(screen.getByText("Appointment booked")).toBeTruthy());
    expect(screen.getByText(/Dr\. Ayesha Khan, .* at 09:30 \(PKT\), online\./)).toBeTruthy();
    expect(screen.getByText(/The Join button appears 15 minutes before the start/)).toBeTruthy();
  });

  it("offers to pay after booking when the doctor has a fee, and to see my appointments", async () => {
    const { user } = await open();
    await user.press((await screen.findAllByRole("button", { name: "09:00" }))[0]);
    await user.press(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Pay PKR 2,500" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "My appointments" })).toBeTruthy();
  });

  it("does not offer to pay when the doctor has set no fee", async () => {
    const { user } = await open({ consultation_fee: null });
    await user.press((await screen.findAllByRole("button", { name: "09:00" }))[0]);
    await user.press(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() => expect(screen.getByText("Appointment booked")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /^Pay / })).toBeNull();
  });

  it("shares the record only when asked, and then needs the code", async () => {
    const { user, backend } = await open();
    await user.press((await screen.findAllByRole("button", { name: "09:00" }))[0]);
    await user.press(screen.getByLabelText("Share my health record with this doctor"));
    await fireEvent(screen.getByLabelText("Share my health record with this doctor"), "valueChange", true);
    expect(screen.getByRole("button", { name: "Confirm booking" })).toBeDisabled(); // no code yet
    await fireEvent.changeText(screen.getByLabelText("One-time code"), "12ab34");
    expect(screen.getByLabelText("One-time code").props.value).toBe("1234"); // digits only
    await user.press(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() => expect(careCalls(backend, "POST", "/appointments")).toHaveLength(1));
    expect(careCalls(backend, "POST", "/appointments")[0].body).toMatchObject({ patient_access_otp: "1234" });
    await waitFor(() => expect(screen.getByText(/Your record was shared with the doctor/)).toBeTruthy());
  });

  it("sends no code when sharing is off", async () => {
    const { user, backend } = await open();
    await user.press((await screen.findAllByRole("button", { name: "09:00" }))[0]);
    await user.press(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() => expect(careCalls(backend, "POST", "/appointments")).toHaveLength(1));
    expect(careCalls(backend, "POST", "/appointments")[0].body).not.toHaveProperty("patient_access_otp");
  });

  it("shows the server's words when the time was just taken, and keeps the form", async () => {
    const data = emptyCare();
    data.bookingConflict = "That time has just been taken or is too soon. Please choose another slot.";
    const { user } = await open({}, data);
    await user.press((await screen.findAllByRole("button", { name: "09:00" }))[0]);
    await user.press(screen.getByRole("button", { name: "Confirm booking" }));
    await waitFor(() => expect(screen.getByText(/has just been taken/)).toBeTruthy());
    expect(screen.getByRole("button", { name: "Confirm booking" })).toBeEnabled();
  });

  it("says when there are no open times at all", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor()];
    data.taken[10] = slotsFor(data, 10).days.flatMap((d) => d.slots.map((s) => s.start)); // everything taken
    await openCareScreen(BookScreen, data, { route: "doctors/[id]/book", initialUrl: "/doctors/10/book" });
    await waitFor(() => expect(screen.getByText(/No open times in the next 2 weeks/)).toBeTruthy());
    expect(clinicTime("2026-12-03T05:00:00Z")).toBe("10:00");
  });
});
