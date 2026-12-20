import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData } from "@/features/health/test-backend";
import { calls, openPatientScreen } from "@/features/health/screens/screen-test-helpers";
import { DoctorDiagnosesScreen } from "./DoctorDiagnosesScreen";
import { DoctorTestsScreen } from "./DoctorTestsScreen";

const page = (items: unknown[]) => ({ items, total: items.length });

describe("doctor diagnoses and tests", () => {
  it("lists a draft and publishes it", async () => {
    const draft = {
      id: 3,
      doctor_name: "Dr. Test",
      status: "draft",
      mine: true,
      current: { title: "Seasonal flu", severity: "mild", patient_summary: "A common virus.", follow_up_date: null },
    };
    const backend = await openPatientScreen(DoctorDiagnosesScreen, emptyData(), {
      route: "patients/[id]/diagnoses",
      initialUrl: "/patients/7/diagnoses",
      extra: (method, path) => {
        if (method === "GET" && path === "/doctor/patients/7/diagnoses") return { status: 200, body: page([draft]) };
        if (method === "POST" && path === "/doctor/patients/7/diagnoses/3/publish")
          return { status: 200, body: { ...draft, status: "published" } };
        return null;
      },
    });
    expect(await screen.findByText("Seasonal flu")).toBeTruthy();
    expect(screen.getByText("Draft, only you see it")).toBeTruthy();
    await userEvent.press(screen.getByText("Publish to patient"));
    await waitFor(() => expect(calls(backend, "POST", "/doctor/patients/7/diagnoses/3/publish")).toHaveLength(1));
  });

  it("will not suggest a test without a reason", async () => {
    const backend = await openPatientScreen(DoctorTestsScreen, emptyData(), {
      route: "patients/[id]/tests",
      initialUrl: "/patients/7/tests",
      extra: (method, path) => {
        if (method === "GET" && path === "/doctor/patients/7/tests") return { status: 200, body: page([]) };
        if (method === "GET" && path === "/doctor/test-catalogue")
          return { status: 200, body: { items: [{ name: "HbA1c", prep: "" }], note: "" } };
        return null;
      },
    });
    await userEvent.press(await screen.findByText("Suggest tests"));
    await userEvent.press(screen.getByText("Suggest to patient"));
    expect(await screen.findByText("Add the test name and why it is needed.")).toBeTruthy();
    expect(calls(backend, "POST", "/doctor/patients/7/tests")).toHaveLength(0);
  });
});
