import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData } from "@/features/health/test-backend";
import { calls, openPatientScreen } from "@/features/health/screens/screen-test-helpers";
import { TrackerScreen } from "./TrackerScreen";

const settings = { share_with_doctors: true, remind_bp: false, remind_sugar: false, remind_weight: false };
const normal = { key: "normal", label: "Normal", tone: "ok" as const };
const reading = {
  id: 1,
  kind: "bp" as const,
  systolic: 118,
  diastolic: 76,
  glucose_mg_dl: null,
  context: null,
  context_label: null,
  measured_at: "2026-12-11T05:00:00Z",
  note: null,
  earlier_entry: false,
  category: normal,
};
const overview = {
  pregnant: false,
  pregnancy_note: null,
  advisory_note: "This is general information, not a diagnosis.",
  settings,
  bp: { last: reading, logged_today: true, warnings: [], paused_note: null },
  sugar: { last: null, logged_today: false, warnings: [], paused_note: null },
  weight: {
    last_kg: null,
    last_date: null,
    height_cm: null,
    bmi: null,
    band: null,
    band_note: null,
    logged_today: false,
    warnings: [],
  },
};
const emptyStats = {
  count: 0,
  average: null,
  highest: null,
  lowest: null,
  percent_in_range: null,
  average_diastolic: null,
  highest_diastolic: null,
  lowest_diastolic: null,
};

function routes(data: object) {
  return (method: string, path: string) => {
    if (path === "/patient/vitals-tracker/overview") return { status: 200, body: data };
    if (path === "/patient/vitals-tracker/trend")
      return { status: 200, body: { kind: "bp", days: 30, points: [], stats: emptyStats, paused_note: null } };
    if (path === "/patient/vitals-tracker/readings" && method === "GET")
      return { status: 200, body: { items: [reading], total: 1, limit: 10, offset: 0 } };
    if (path === "/patient/vitals-tracker/readings" && method === "POST") return { status: 201, body: reading };
    return null;
  };
}

describe("TrackerScreen", () => {
  it("shows today's reading with its category and the advisory note", async () => {
    await openPatientScreen(TrackerScreen, emptyData(), { extra: routes(overview) });
    await waitFor(() => expect(screen.getAllByText("118/76 mmHg").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Normal").length).toBeGreaterThan(0);
    expect(screen.getByText(/not a diagnosis/)).toBeTruthy();
  });

  it("refuses a pressure whose top number is not above the bottom one, without calling the server", async () => {
    const backend = await openPatientScreen(TrackerScreen, emptyData(), { extra: routes(overview) });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Upper number (systolic)"), "80");
    await user.type(screen.getByLabelText("Lower number (diastolic)"), "90");
    await user.press(screen.getByRole("button", { name: "Log now" }));
    expect(screen.getByText("The upper number must be higher than the lower number.")).toBeTruthy();
    expect(calls(backend, "POST", "/patient/vitals-tracker/readings")).toHaveLength(0);
  });

  it("logs a reading", async () => {
    const backend = await openPatientScreen(TrackerScreen, emptyData(), { extra: routes(overview) });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Upper number (systolic)"), "120");
    await user.type(screen.getByLabelText("Lower number (diastolic)"), "80");
    await user.press(screen.getByRole("button", { name: "Log now" }));
    await waitFor(() => expect(calls(backend, "POST", "/patient/vitals-tracker/readings")).toHaveLength(1));
  });

  it("shows an urgent warning as an error and the pregnancy note", async () => {
    const urgent = {
      ...overview,
      pregnant: true,
      pregnancy_note: "Pregnancy ranges are different. Ask your doctor what is right for you.",
      bp: {
        ...overview.bp,
        last: { ...reading, systolic: 190, diastolic: 125, category: null },
        warnings: [
          {
            code: "bp_crisis",
            level: "urgent" as const,
            title: "Very high blood pressure",
            text: "Please seek medical care now.",
          },
        ],
      },
    };
    await openPatientScreen(TrackerScreen, emptyData(), { extra: routes(urgent) });
    await waitFor(() => expect(screen.getByText(/Pregnancy ranges are different/)).toBeTruthy());
    expect(screen.getByText(/Please seek medical care now/)).toBeTruthy();
  });

  it("switches to the sugar tab and asks for the sugar in mg/dL", async () => {
    await openPatientScreen(TrackerScreen, emptyData(), { extra: routes(overview) });
    const user = userEvent.setup();
    await user.press(await screen.findByRole("radio", { name: "Sugar" }));
    expect(await screen.findByLabelText("Sugar (mg/dL)")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Log now" }));
    expect(screen.getByText("Enter your sugar in mg/dL, for example 110.")).toBeTruthy();
  });
});
