import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData } from "../test-backend";
import { VitalsScreen } from "./VitalsScreen";
import { calls, openPatientScreen } from "./screen-test-helpers";

const reading = (id: number, bp: string, sugar: string, day: string) => ({
  id,
  user_id: 7,
  blood_pressure: bp,
  sugar_level: sugar,
  created_at: `2026-11-${day}T08:00:00Z`,
});

describe("VitalsScreen", () => {
  it("says it does not judge readings", async () => {
    await openPatientScreen(VitalsScreen, emptyData());
    await waitFor(() => expect(screen.getByText(/does not tell you whether a reading is healthy/)).toBeTruthy());
  });

  it("invites the first reading when there are none", async () => {
    await openPatientScreen(VitalsScreen, emptyData());
    await waitFor(() => expect(screen.getByText(/No readings yet/)).toBeTruthy());
  });

  it("asks for each number, and refuses a typing mistake without calling the server", async () => {
    const backend = await openPatientScreen(VitalsScreen, emptyData());
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Save reading" }));
    expect(screen.getByText(/Enter the upper number/)).toBeTruthy();
    expect(screen.getByText(/Enter the lower number/)).toBeTruthy();
    expect(screen.getByText(/Enter the sugar level/)).toBeTruthy();
    await user.type(screen.getByLabelText("Upper (systolic)"), "80");
    await user.type(screen.getByLabelText("Lower (diastolic)"), "120");
    await user.type(screen.getByLabelText("Sugar level"), "95");
    await user.press(screen.getByRole("button", { name: "Save reading" }));
    expect(screen.getByText("The lower number must be smaller than the upper number.")).toBeTruthy();
    expect(calls(backend, "POST", "/patient/vitals/basic")).toHaveLength(0);
  });

  it("saves 120/80 and 95 (no units in the stored text), shows it, and clears the form", async () => {
    const backend = await openPatientScreen(VitalsScreen, emptyData());
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Upper (systolic)"), "120");
    await user.type(screen.getByLabelText("Lower (diastolic)"), "80");
    await user.type(screen.getByLabelText("Sugar level"), "95");
    await user.press(screen.getByRole("button", { name: "Save reading" }));
    await waitFor(() => expect(calls(backend, "POST", "/patient/vitals/basic")).toHaveLength(1));
    expect(calls(backend, "POST", "/patient/vitals/basic")[0].body).toEqual({
      blood_pressure: "120/80",
      sugar_level: "95",
    });
    await waitFor(() => expect(screen.getByText("Reading saved.")).toBeTruthy());
    expect(screen.getByLabelText("Upper (systolic)").props.value).toBe("");
    await waitFor(() => expect(screen.getByText("Blood pressure: 120/80 mmHg")).toBeTruthy());
    expect(screen.getByText("Sugar level: 95 mg/dL")).toBeTruthy();
  });

  it("shows the latest reading, two charts with text summaries, and the recent readings", async () => {
    const data = emptyData();
    data.vitals = [reading(2, "130/85", "110", "20"), reading(1, "120/80", "95", "10")];
    await openPatientScreen(VitalsScreen, data);
    await waitFor(() => expect(screen.getByText("Blood pressure: 130/85 mmHg")).toBeTruthy());
    expect(screen.getByLabelText("Blood pressure over the last 2 readings. Latest 130 over 85.")).toBeTruthy();
    expect(screen.getByLabelText("Sugar level over the last 2 readings. Latest 110.")).toBeTruthy();
    expect(screen.getByText("BP 120/80 · Sugar 95")).toBeTruthy();
  });

  it("shows a reading it cannot parse as typed, and still lists it", async () => {
    const data = emptyData();
    data.vitals = [reading(1, "about one-twenty", "fasting", "10")];
    await openPatientScreen(VitalsScreen, data);
    await waitFor(() => expect(screen.getByText("Blood pressure: about one-twenty")).toBeTruthy());
    expect(screen.getByText("Sugar level: fasting")).toBeTruthy();
  });

  it("with one reading shows no chart (a line needs two points)", async () => {
    const data = emptyData();
    data.vitals = [reading(1, "120/80", "95", "10")];
    await openPatientScreen(VitalsScreen, data);
    await waitFor(() => expect(screen.getByText("Blood pressure: 120/80 mmHg")).toBeTruthy());
    expect(screen.queryByLabelText(/over the last/)).toBeNull();
  });
});
