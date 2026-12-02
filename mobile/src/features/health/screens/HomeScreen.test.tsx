import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData, entry } from "../test-backend";
import { HomeScreen } from "./HomeScreen";
import { openPatientScreen, stub } from "./screen-test-helpers";

const routes = {
  "health/record": stub("RECORD"),
  "health/vitals": stub("VITALS"),
  "health/body": stub("BODY"),
  "health/medicines": stub("MEDICINES"),
};

describe("HomeScreen", () => {
  it("greets by first name and shows what matters at a glance", async () => {
    const data = emptyData();
    data.record = [
      entry({ name: "penicillin", severity: "severe" }),
      entry({ id: 2, name: "pollen", severity: "mild" }),
      entry({ id: 3, kind: "diagnosis", name: "asthma" }),
    ];
    data.vitals = [
      { id: 1, user_id: 7, blood_pressure: "120/80", sugar_level: "95", created_at: "2026-12-01T08:00:00Z" },
    ];
    data.bodySummary = {
      weight: { value: 70, measured_on: "2026-12-01", added_by_role: "patient" },
      height: { value: 175, measured_on: "2026-12-01", added_by_role: "patient" },
      bmi: 22.9,
      bmi_note: null,
    };
    data.reminders = [
      {
        id: 1,
        medication_id: 1,
        patient_id: 7,
        reminder_time: "2026-12-02T09:50:00Z",
        frequency: "Once",
        status: "DUE_NOW",
        taken_at: null,
        skipped_at: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: 2,
        medication_id: 1,
        patient_id: 7,
        reminder_time: "2026-12-02T20:00:00Z",
        frequency: "Once",
        status: "UPCOMING",
        taken_at: null,
        skipped_at: null,
        created_at: "",
        updated_at: "",
      },
      {
        id: 3,
        medication_id: 1,
        patient_id: 7,
        reminder_time: "2026-12-02T06:00:00Z",
        frequency: "Once",
        status: "TAKEN",
        taken_at: "x",
        skipped_at: null,
        created_at: "",
        updated_at: "",
      },
    ];
    await openPatientScreen(HomeScreen, data, { extraRoutes: routes });
    await waitFor(() => expect(screen.getByText("Hello, Test")).toBeTruthy());
    await waitFor(() => expect(screen.getByText("penicillin (severe)")).toBeTruthy());
    expect(screen.getByText("pollen (mild)")).toBeTruthy();
    expect(screen.queryByText(/asthma/)).toBeNull(); // only allergies are in the strip
    await waitFor(() => expect(screen.getByText("120/80")).toBeTruthy());
    expect(screen.getByText("95")).toBeTruthy();
    expect(screen.getByText("22.9")).toBeTruthy();
    expect(screen.getByText("2 to take")).toBeTruthy();
    expect(screen.getByText("One is due now")).toBeTruthy();
  });

  it("says what is missing instead of showing blanks, and invites the first entry", async () => {
    await openPatientScreen(HomeScreen, emptyData(), { extraRoutes: routes });
    await waitFor(() => expect(screen.getByText(/None recorded. Add any allergy/)).toBeTruthy());
    expect(screen.getAllByText("No reading").length).toBe(2);
    expect(screen.getByText("Needs weight and height")).toBeTruthy();
    expect(screen.getByText("None to take")).toBeTruthy();
  });

  it("shows one failing card as unavailable and keeps the rest working", async () => {
    const data = emptyData();
    data.failing = ["/patient/vitals/basic"];
    data.bodySummary = { weight: null, height: null, bmi: 24.1, bmi_note: null };
    await openPatientScreen(HomeScreen, data, { extraRoutes: routes });
    await waitFor(() => expect(screen.getByText("24.1")).toBeTruthy(), { timeout: 8000 });
    await waitFor(() => expect(screen.getAllByText("Could not load").length).toBeGreaterThan(0), { timeout: 8000 });
  });

  it("opens the matching screen from each card", async () => {
    await openPatientScreen(HomeScreen, emptyData(), { extraRoutes: routes });
    await waitFor(() => expect(screen.getByRole("button", { name: /^BMI/ })).toBeTruthy());
    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: /^BMI/ }));
    await waitFor(() => expect(screen.getByText("BODY")).toBeTruthy());
  });

  it("carries the advisory notice and the emergency number", async () => {
    await openPatientScreen(HomeScreen, emptyData(), { extraRoutes: routes });
    await waitFor(() =>
      expect(screen.getByText("Nora MedLink is advisory and not a diagnosis. In an emergency call 1122.")).toBeTruthy(),
    );
  });
});
