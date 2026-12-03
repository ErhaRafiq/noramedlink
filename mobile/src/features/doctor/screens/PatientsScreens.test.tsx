import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { confirmDialogs } from "@/features/health/screens/screen-test-helpers";
import { aPrescription, emptyDoctor } from "../test-backend";
import { openDoctorScreen } from "./doctor-test-helpers";
import { PatientRecordScreen } from "./PatientRecordScreen";
import { PatientsScreen } from "./PatientsScreen";

const inHour = () => new Date(Date.now() + 3600_000).toISOString();
const entry = (over: object) => ({
  id: 1,
  kind: "allergy",
  name: "Penicillin",
  note: null,
  severity: "severe",
  since: null,
  status: "active",
  added_by_role: "patient",
  added_by_name: null,
  recognised: true,
  created_at: "",
  updated_at: "",
  ...over,
});

describe("PatientsScreen", () => {
  it("opens a record with the patient's code, sends nothing else, and goes to the record", async () => {
    const { sent } = await openDoctorScreen(PatientsScreen, emptyDoctor(), {
      route: "patients/index",
      initialUrl: "/patients",
    });
    const user = userEvent.setup();
    expect(screen.getByRole("button", { name: "Open record" })).toBeDisabled();
    await user.type(screen.getByLabelText("One-time code"), "K7M2QX");
    await user.press(screen.getByRole("button", { name: "Open record" }));
    await waitFor(() => expect(sent.unlock).toEqual(["K7M2QX"]));
    await waitFor(() => expect(screen.getByText("RECORD-PAGE")).toBeTruthy());
  });

  it("shows the server's words for a wrong or used code and stays here", async () => {
    const data = emptyDoctor();
    data.unlockAnswer = { status: 404, body: { detail: "Invalid or expired patient dashboard OTP." } };
    await openDoctorScreen(PatientsScreen, data, { route: "patients/index", initialUrl: "/patients" });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("One-time code"), "WRONG1");
    await user.press(screen.getByRole("button", { name: "Open record" }));
    await waitFor(() => expect(screen.getByText("Invalid or expired patient dashboard OTP.")).toBeTruthy());
    expect(screen.queryByText("RECORD-PAGE")).toBeNull();
  });

  it("lists the records that are open, with time left and the last reading as written", async () => {
    const data = emptyDoctor();
    data.overview.patients = [
      {
        id: 7,
        name: "Sara Ahmed",
        email: "s@x.com",
        latestVitals: { bloodPressure: "190/120", sugarLevel: "95", createdAt: "2026-11-01T08:00:00Z" },
        recordCount: 0,
        appointmentCount: 1,
        accessExpiresAt: inHour(),
      },
    ];
    await openDoctorScreen(PatientsScreen, data, { route: "patients/index", initialUrl: "/patients" });
    await waitFor(() => expect(screen.getByText("Sara Ahmed")).toBeTruthy());
    expect(screen.getByText(/Access ends in about 1 h/)).toBeTruthy();
    expect(screen.getByText(/blood pressure 190\/120, sugar 95/)).toBeTruthy();
    expect(screen.queryByText(/high|danger|normal|abnormal/i)).toBeNull();
  });

  it("ends access only after confirmation", async () => {
    const data = emptyDoctor();
    data.overview.patients = [
      {
        id: 7,
        name: "Sara Ahmed",
        email: "s@x.com",
        latestVitals: null,
        recordCount: 0,
        appointmentCount: 0,
        accessExpiresAt: inHour(),
      },
    ];
    const spy = confirmDialogs();
    const { sent } = await openDoctorScreen(PatientsScreen, data, { route: "patients/index", initialUrl: "/patients" });
    await userEvent.setup().press(await screen.findByRole("button", { name: "End access to Sara Ahmed" }));
    await waitFor(() => expect(sent.ended).toEqual([7]));
    spy.mockRestore();
  });

  it("says no record is open when there is none", async () => {
    await openDoctorScreen(PatientsScreen, emptyDoctor(), { route: "patients/index", initialUrl: "/patients" });
    await waitFor(() => expect(screen.getByText("No records open")).toBeTruthy());
  });
});

describe("PatientRecordScreen", () => {
  const open = (data = emptyDoctor()) =>
    openDoctorScreen(PatientRecordScreen, data, {
      route: "patients/[id]/index",
      initialUrl: "/patients/7?name=Sara%20Ahmed",
    });

  it("shows the record by kind, with who added each entry, and the readings as written", async () => {
    const data = emptyDoctor();
    data.record = [
      entry({}) as never,
      entry({
        id: 2,
        kind: "chronic_condition",
        name: "Asthma",
        severity: null,
        added_by_role: "doctor",
        added_by_name: "Dr. Khan",
      }) as never,
      entry({ id: 3, kind: "diagnosis", name: "Old thing", severity: null, status: "resolved" }) as never,
    ];
    data.overview.patients = [
      {
        id: 7,
        name: "Sara Ahmed",
        email: "",
        latestVitals: { bloodPressure: "130/85", sugarLevel: "110", createdAt: "2026-11-01T08:00:00Z" },
        recordCount: 0,
        appointmentCount: 0,
        accessExpiresAt: inHour(),
      },
    ];
    data.overview.medications = [
      {
        id: 1,
        userId: 7,
        name: "Metformin",
        dosage: "500 mg",
        status: "ACTIVE",
        createdAt: "",
        patientName: "Sara Ahmed",
      },
    ];
    data.prescriptions = [aPrescription()];
    await open(data);
    await waitFor(() => expect(screen.getByText("Penicillin (severe)")).toBeTruthy());
    expect(screen.getByText("Asthma")).toBeTruthy();
    expect(screen.getByText("Added by Dr. Khan")).toBeTruthy();
    expect(screen.queryByText("Old thing")).toBeNull(); // resolved entries are not listed
    expect(screen.getByText(/130\/85 · sugar 110/)).toBeTruthy();
    expect(screen.getByText("Metformin, 500 mg")).toBeTruthy();
    expect(screen.getByText("Weight 61 kg (1 Nov 2026, entered by patient)")).toBeTruthy();
    expect(await screen.findByText("Paracetamol, 500 mg, twice a day, 3 days")).toBeTruthy();
  });

  it("goes to prescribing", async () => {
    await open();
    await userEvent.setup().press(await screen.findByRole("button", { name: "Write a prescription" }));
    await waitFor(() => expect(screen.getByText("PRESCRIBE-PAGE")).toBeTruthy());
  });

  it("shows only 'Access has ended' when the grant is over, and none of the record", async () => {
    const data = emptyDoctor();
    data.closed = [7];
    data.record = [entry({}) as never];
    await open(data);
    await waitFor(() => expect(screen.getByText("Access has ended")).toBeTruthy());
    expect(screen.queryByText("Penicillin (severe)")).toBeNull();
    expect(screen.queryByRole("button", { name: "Write a prescription" })).toBeNull();
  });

  it("cancels a prescription only after confirmation, and ends access", async () => {
    const data = emptyDoctor();
    data.prescriptions = [aPrescription()];
    const spy = confirmDialogs();
    const { sent } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Cancel prescription" }));
    await waitFor(() => expect(sent.cancelledRx).toEqual([300]));
    await user.press(screen.getByRole("button", { name: "End access" }));
    await waitFor(() => expect(sent.ended).toEqual([7]));
    spy.mockRestore();
  });
});
