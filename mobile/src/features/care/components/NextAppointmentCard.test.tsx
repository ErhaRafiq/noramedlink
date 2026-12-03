import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { anAppointment, emptyCare } from "../test-backend";
import { openCareScreen } from "../screens/care-test-helpers";
import { NextAppointmentCard } from "./NextAppointmentCard";

const iso = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

describe("NextAppointmentCard", () => {
  it("shows the soonest upcoming appointment", async () => {
    const data = emptyCare();
    data.appointments = [
      anAppointment({ id: 1, doctor_name: "Dr. Later", date: iso(96) }),
      anAppointment({ id: 2, doctor_name: "Dr. Sooner", date: iso(30) }),
      anAppointment({ id: 3, doctor_name: "Dr. Past", date: iso(-30), status: "COMPLETED" }),
    ];
    await openCareScreen(NextAppointmentCard, data);
    await waitFor(() => expect(screen.getByText("Dr. Sooner")).toBeTruthy());
    expect(screen.queryByText("Dr. Later")).toBeNull();
    expect(screen.queryByText("Dr. Past")).toBeNull();
    expect(screen.getByText("In clinic")).toBeTruthy();
  });

  it("still finds the soonest one when there are more than a page of appointments", async () => {
    const data = emptyCare();
    data.appointments = Array.from({ length: 25 }, (_, i) =>
      anAppointment({ id: i + 1, doctor_name: `Dr. N${String(i + 1).padStart(2, "0")}`, date: iso(24 + i) }),
    );
    await openCareScreen(NextAppointmentCard, data);
    await waitFor(() => expect(screen.getByText("Dr. N01")).toBeTruthy());
  });

  it("explains when the doctor has not added the link for an online visit", async () => {
    const data = emptyCare();
    data.appointments = [anAppointment({ mode: "online" })];
    await openCareScreen(NextAppointmentCard, data);
    await waitFor(() => expect(screen.getByText(/The doctor has not added the meeting link yet/)).toBeTruthy());
  });

  it("invites booking when nothing is coming up", async () => {
    await openCareScreen(NextAppointmentCard, emptyCare());
    await waitFor(() => expect(screen.getByText("No upcoming appointment.")).toBeTruthy());
    await userEvent.setup().press(screen.getByRole("button", { name: "Find a doctor" }));
    await waitFor(() => expect(screen.getByText("DOCTORS-PAGE")).toBeTruthy());
  });

  it("says the appointments could not be loaded without hiding the rest of the page", async () => {
    const data = emptyCare();
    data.failing = ["/appointments"];
    await openCareScreen(NextAppointmentCard, data);
    await waitFor(() => expect(screen.getByText("Your appointments could not be loaded.")).toBeTruthy(), {
      timeout: 8000,
    });
  });
});
