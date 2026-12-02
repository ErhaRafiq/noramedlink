import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { aProfile, emptyData } from "../test-backend";
import { BodyScreen } from "./BodyScreen";
import { calls, confirmDialogs, openPatientScreen } from "./screen-test-helpers";

const measured = (value: number) => ({ value, measured_on: "2026-12-01", added_by_role: "patient" as const });

describe("BodyScreen", () => {
  it("shows BMI with what it is, and the weight and height it came from", async () => {
    const data = emptyData();
    data.bodySummary = { weight: measured(70), height: measured(175), bmi: 22.9, bmi_note: null };
    await openPatientScreen(BodyScreen, data);
    await waitFor(() => expect(screen.getByText("22.9")).toBeTruthy());
    expect(screen.getByText("Weight: 70 kg (1 Dec 2026)")).toBeTruthy();
    expect(screen.getByText("Height: 175 cm (1 Dec 2026)")).toBeTruthy();
    expect(screen.getByText(/It is a number, not a verdict/)).toBeTruthy();
  });

  it("explains why there is no BMI instead of showing zero", async () => {
    const data = emptyData();
    data.bodySummary = { weight: measured(70), height: null, bmi: null, bmi_note: "Add a height to see your BMI." };
    await openPatientScreen(BodyScreen, data);
    await waitFor(() => expect(screen.getByText("Add a height to see your BMI.")).toBeTruthy());
    expect(screen.getByText("Height: not recorded")).toBeTruthy();
  });

  it("refuses an impossible weight, an impossible height and an empty form, without calling the server", async () => {
    const backend = await openPatientScreen(BodyScreen, emptyData());
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Save reading" }));
    expect(screen.getByText("Enter a weight, a height, or both.")).toBeTruthy();
    await user.type(screen.getByLabelText("Weight (kg)"), "900");
    await user.type(screen.getByLabelText("Height (cm)"), "10");
    await user.press(screen.getByRole("button", { name: "Save reading" }));
    expect(screen.getByText(/That weight is not possible/)).toBeTruthy();
    expect(screen.getByText(/That height is not possible/)).toBeTruthy();
    expect(calls(backend, "POST", "/patient/body-measurements")).toHaveLength(0);
  });

  it("saves a reading in kilograms, clears the form and shows it in the history", async () => {
    const backend = await openPatientScreen(BodyScreen, emptyData());
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Weight (kg)"), "71.5");
    await user.type(screen.getByLabelText("Height (cm)"), "172");
    await user.press(screen.getByRole("button", { name: "Save reading" }));
    await waitFor(() => expect(calls(backend, "POST", "/patient/body-measurements")).toHaveLength(1));
    expect(calls(backend, "POST", "/patient/body-measurements")[0].body).toEqual({
      weight: 71.5,
      weight_unit: "kg",
      height_cm: 172,
    });
    await waitFor(() => expect(screen.getByText("Reading saved.")).toBeTruthy());
    expect(screen.getByLabelText("Weight (kg)").props.value).toBe("");
    await waitFor(() => expect(screen.getByText("71.5 kg · 172 cm")).toBeTruthy());
  });

  it("sends pounds as pounds, so the server does the conversion once", async () => {
    const backend = await openPatientScreen(BodyScreen, emptyData());
    const user = userEvent.setup();
    await user.press(await screen.findByRole("radio", { name: "lb" }));
    await user.type(screen.getByLabelText("Weight (lb)"), "154");
    await user.press(screen.getByRole("button", { name: "Save reading" }));
    await waitFor(() => expect(calls(backend, "POST", "/patient/body-measurements")).toHaveLength(1));
    expect(calls(backend, "POST", "/patient/body-measurements")[0].body).toEqual({ weight: 154, weight_unit: "lb" });
  });

  it("lets a patient remove their own reading, after asking, but not one a doctor added", async () => {
    const data = emptyData();
    data.body = [
      {
        id: 11,
        weight_kg: 70,
        height_cm: null,
        measured_on: "2026-11-30",
        added_by_role: "patient",
        added_by_name: null,
        created_at: "",
      },
      {
        id: 12,
        weight_kg: 69,
        height_cm: null,
        measured_on: "2026-11-20",
        added_by_role: "doctor",
        added_by_name: "Dr. Bilal",
        created_at: "",
      },
    ];
    const dialog = confirmDialogs();
    const backend = await openPatientScreen(BodyScreen, data);
    await waitFor(() => expect(screen.getByText("Added by Dr. Bilal")).toBeTruthy());
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1); // only the patient's own
    await userEvent.setup().press(screen.getByRole("button", { name: "Remove" }));
    expect(dialog).toHaveBeenCalled();
    await waitFor(() => expect(calls(backend, "DELETE", "/patient/body-measurements/11")).toHaveLength(1));
    dialog.mockRestore();
  });

  it("draws a weight chart with a text summary once there are two readings", async () => {
    const data = emptyData();
    data.body = [
      {
        id: 1,
        weight_kg: 72,
        height_cm: null,
        measured_on: "2026-11-01",
        added_by_role: "patient",
        added_by_name: null,
        created_at: "",
      },
      {
        id: 2,
        weight_kg: 70,
        height_cm: null,
        measured_on: "2026-12-01",
        added_by_role: "patient",
        added_by_name: null,
        created_at: "",
      },
    ];
    await openPatientScreen(BodyScreen, data);
    await waitFor(() =>
      expect(screen.getByLabelText(/Weight over the last 2 readings. Latest 70 kilograms/)).toBeTruthy(),
    );
  });

  describe("pregnancy status", () => {
    it("is offered to women, with the stale-status warning", async () => {
      const data = emptyData();
      data.profile = aProfile({
        pregnancy: { status: "pregnant", set_on: "2025-01-01", set_by_role: "patient", expired: true, max_months: 10 },
      });
      await openPatientScreen(BodyScreen, data);
      await waitFor(() => expect(screen.getByText("Pregnancy status")).toBeTruthy());
      expect(screen.getByText(/more than 10 months ago/)).toBeTruthy();
    });

    it("is not shown to men", async () => {
      const data = emptyData();
      data.profile = aProfile({ gender: "male" });
      await openPatientScreen(BodyScreen, data);
      await waitFor(() => expect(screen.getByText("Weight, height and BMI")).toBeTruthy());
      expect(screen.queryByText("Pregnancy status")).toBeNull();
    });

    it("saves a change", async () => {
      const backend = await openPatientScreen(BodyScreen, emptyData());
      await userEvent.setup().press(await screen.findByRole("radio", { name: "Not pregnant" }));
      await waitFor(() => expect(calls(backend, "PUT", "/patient/pregnancy-status")).toHaveLength(1));
      expect(calls(backend, "PUT", "/patient/pregnancy-status")[0].body).toEqual({ status: "not_pregnant" });
    });
  });
});
