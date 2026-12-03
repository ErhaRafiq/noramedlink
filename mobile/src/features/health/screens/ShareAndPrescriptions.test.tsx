import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { aPrescription, doctorRoutes, emptyDoctor } from "@/features/doctor/test-backend";
import { emptyData } from "@/features/health/test-backend";
import { PrescriptionsScreen } from "./PrescriptionsScreen";
import { ShareRecordScreen } from "./ShareRecordScreen";
import { openPatientScreen } from "./screen-test-helpers";

describe("ShareRecordScreen", () => {
  it("makes a one-time code and says how long it lasts", async () => {
    const routes = doctorRoutes(emptyDoctor());
    await openPatientScreen(ShareRecordScreen, emptyData(), { extra: routes.extra });
    expect(screen.queryByText("K7M2QX")).toBeNull();
    await userEvent.setup().press(screen.getByRole("button", { name: "Make a one-time code" }));
    await waitFor(() => expect(screen.getByText("K7M2QX")).toBeTruthy());
    expect(screen.getByText(/stops working in about (9|10) minutes/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make a new code" })).toBeTruthy();
    expect(screen.getByText(/You are told when a doctor opens it/)).toBeTruthy();
  });

  it("shows the server's words when no code can be made", async () => {
    const data = emptyDoctor();
    data.limited = ["/patient/dashboard-otp"];
    const routes = doctorRoutes(data);
    await openPatientScreen(ShareRecordScreen, emptyData(), { extra: routes.extra });
    await userEvent.setup().press(screen.getByRole("button", { name: "Make a one-time code" }));
    await waitFor(() => expect(screen.getByText("Too many requests. Try again in 30 seconds.")).toBeTruthy());
  });
});

describe("PrescriptionsScreen", () => {
  it("lists prescriptions, with a cancelled one marked", async () => {
    const data = emptyDoctor();
    data.prescriptions = [aPrescription(), aPrescription({ id: 301, status: "cancelled" })];
    await openPatientScreen(PrescriptionsScreen, emptyData(), { extra: doctorRoutes(data).extra });
    await waitFor(() => expect(screen.getAllByText("Dr. Ayesha Khan")).toHaveLength(2));
    expect(screen.getAllByText("Paracetamol")).toHaveLength(2);
    expect(screen.getByText("Cancelled")).toBeTruthy();
  });

  it("invites nothing when there are none", async () => {
    await openPatientScreen(PrescriptionsScreen, emptyData(), { extra: doctorRoutes(emptyDoctor()).extra });
    await waitFor(() => expect(screen.getByText("No prescriptions yet")).toBeTruthy());
  });
});
