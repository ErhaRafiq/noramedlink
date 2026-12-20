import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData } from "@/features/health/test-backend";
import { calls, openPatientScreen } from "@/features/health/screens/screen-test-helpers";
import { DiagnosesScreen } from "./DiagnosesScreen";
import { TestsScreen } from "./TestsScreen";

const diagnosis = {
  id: 1,
  doctor_id: 5,
  doctor_name: "Dr. Test",
  status: "published",
  is_new: true,
  published_at: "2026-12-01T08:00:00Z",
  resolved_at: null,
  updated_at: "2026-12-01T08:00:00Z",
  current: {
    version: 1,
    title: "Seasonal flu",
    icd_code: null,
    severity: "mild",
    patient_summary: "A common virus. It should settle with rest.",
    notes_doc: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Rest and drink water" }] }],
    },
    symptoms: ["cough"],
    advice: "Sleep early.",
    follow_up_date: null,
  },
  medicines: [],
  note: "Written by your doctor.",
};

const test = {
  id: 9,
  doctor_id: 5,
  doctor_name: "Dr. Test",
  name: "HbA1c",
  reason: "Check long-term sugar",
  urgency: "soon",
  prep: null,
  due_date: null,
  status: "suggested",
  done_at: null,
  report: null,
  is_new: false,
};

const page = (items: unknown[]) => ({ items, total: items.length, limit: 50, offset: 0 });

describe("diagnoses and tests", () => {
  it("shows the summary and reveals the notes on Read more", async () => {
    await openPatientScreen(DiagnosesScreen, emptyData(), {
      extra: (method, path) =>
        method === "GET" && path === "/patient/diagnoses" ? { status: 200, body: page([diagnosis]) } : null,
    });
    expect(await screen.findByText("Seasonal flu")).toBeTruthy();
    expect(screen.getByText("A common virus. It should settle with rest.")).toBeTruthy();
    expect(screen.queryByText("Rest and drink water")).toBeNull();
    await userEvent.press(screen.getByText("Read more"));
    expect(await screen.findByText("Rest and drink water")).toBeTruthy();
    expect(screen.getByText("Advice: Sleep early.")).toBeTruthy();
  });

  it("says so when there are no diagnoses", async () => {
    await openPatientScreen(DiagnosesScreen, emptyData(), {
      extra: (method, path) =>
        method === "GET" && path === "/patient/diagnoses" ? { status: 200, body: page([]) } : null,
    });
    expect(await screen.findByText("No diagnoses yet")).toBeTruthy();
  });

  it("marks a suggested test done", async () => {
    const backend = await openPatientScreen(TestsScreen, emptyData(), {
      extra: (method, path) => {
        if (method === "GET" && path === "/patient/tests") return { status: 200, body: page([test]) };
        if (method === "POST" && path === "/patient/tests/9/done")
          return { status: 200, body: { ...test, status: "done" } };
        return null;
      },
    });
    expect(await screen.findByText("HbA1c")).toBeTruthy();
    await userEvent.press(screen.getByText("Mark done"));
    await waitFor(() => expect(calls(backend, "POST", "/patient/tests/9/done")).toHaveLength(1));
  });
});
