import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData } from "@/features/health/test-backend";
import { calls, openPatientScreen } from "@/features/health/screens/screen-test-helpers";
import { CycleScreen } from "./CycleScreen";

const settings = { usual_cycle_length: 28, usual_period_length: 5, share_with_doctors: false };
const base = {
  available: true,
  set_up: true,
  paused: false,
  today_date: "2026-12-11",
  settings,
  today: { kind: "period_in", headline: "Period in 5 days", cycle_day: 24, phase: "luteal", days: 5 },
  prediction: {
    next_period: "2026-12-16",
    range_start: "2026-12-14",
    range_end: "2026-12-18",
    ovulation: "2026-12-02",
    fertile_start: "2026-11-27",
    fertile_end: "2026-12-03",
    cycle_length: 28,
    confidence: "medium" as const,
    based_on_cycles: 3,
  },
  averages: {
    cycles_counted: 3,
    cycle_length: 28,
    period_length: 5,
    shortest_cycle: 27,
    longest_cycle: 29,
    variation_days: 2,
    regularity: "regular" as const,
  },
  warnings: [],
  current_period: null,
  last_period_start: "2026-11-18",
  note: "Advisory only.",
};

function routes(overview: object) {
  return (method: string, path: string) => {
    if (path === "/patient/cycle/overview") return { status: 200, body: overview };
    if (path === "/patient/cycle/periods" && method === "GET")
      return { status: 200, body: { items: [], total: 0, limit: 24, offset: 0 } };
    if (path === "/patient/cycle/calendar") return { status: 200, body: { month: "2026-12", paused: false, days: [] } };
    if (path.startsWith("/patient/cycle/logs/")) return { status: 200, body: null };
    if (path === "/patient/cycle/periods/start")
      return {
        status: 200,
        body: {
          ...overview,
          current_period: { id: 1, start_date: "2026-12-11", end_date: null, length_days: null, ongoing: true },
        },
      };
    return null;
  };
}

describe("CycleScreen", () => {
  it("says it is only for female patients when the server says it is not available", async () => {
    await openPatientScreen(CycleScreen, emptyData(), {
      extra: routes({ available: false, set_up: false, paused: false, warnings: [] }),
    });
    await waitFor(() => expect(screen.getByText(/only available for female patients/)).toBeTruthy());
    expect(screen.queryByText("My period started today")).toBeNull();
  });

  it("shows today's card, the prediction and the advisory note", async () => {
    await openPatientScreen(CycleScreen, emptyData(), { extra: routes(base) });
    await waitFor(() => expect(screen.getByText("Period in 5 days")).toBeTruthy());
    expect(screen.getByText(/Next period: 16 Dec 2026/)).toBeTruthy();
    expect(screen.getByText("Medium confidence")).toBeTruthy();
    expect(screen.getByText(/cannot be used to prevent or plan a pregnancy/)).toBeTruthy();
  });

  it("starts a period with one tap", async () => {
    const backend = await openPatientScreen(CycleScreen, emptyData(), { extra: routes(base) });
    await userEvent.setup().press(await screen.findByRole("button", { name: "My period started today" }));
    await waitFor(() => expect(calls(backend, "POST", "/patient/cycle/periods/start")).toHaveLength(1));
  });

  it("pauses predictions and hides warnings while pregnant", async () => {
    const paused = {
      ...base,
      paused: true,
      prediction: null,
      today: null,
      warnings: [],
      note: "Predictions and warnings are paused while your profile says you are pregnant.",
    };
    await openPatientScreen(CycleScreen, emptyData(), { extra: routes(paused) });
    await waitFor(() => expect(screen.getByText("Predictions paused")).toBeTruthy());
    expect(screen.queryByText(/Next period/)).toBeNull();
  });

  it("refuses unusable lengths during set-up without calling the server", async () => {
    const backend = await openPatientScreen(CycleScreen, emptyData(), {
      extra: routes({ available: true, set_up: false, paused: false, warnings: [] }),
    });
    const user = userEvent.setup();
    const field = await screen.findByLabelText("Usual cycle length (days)");
    await user.clear(field);
    await user.type(field, "10");
    await user.press(screen.getByRole("button", { name: "Start tracking" }));
    expect(screen.getByText("Usual cycle length must be between 15 and 90 days.")).toBeTruthy();
    expect(calls(backend, "PUT", "/patient/cycle/settings")).toHaveLength(0);
  });
});
