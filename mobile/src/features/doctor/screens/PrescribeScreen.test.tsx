import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";

import { aCheck, anAlert, emptyDoctor } from "../test-backend";
import { openDoctorScreen } from "./doctor-test-helpers";
import { PrescribeScreen } from "./PrescribeScreen";

const open = (data = emptyDoctor()) =>
  openDoctorScreen(PrescribeScreen, data, {
    route: "patients/[id]/prescribe",
    initialUrl: "/patients/7/prescribe?name=Sara%20Ahmed",
  });

async function typeMedicine(user: ReturnType<typeof userEvent.setup>, name = "Ibuprofen") {
  await user.type(screen.getByLabelText("Name"), name);
}

describe("PrescribeScreen", () => {
  it("does not allow a check until the medicine has a name", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Check for safety" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Confirm prescription" })).toBeNull();
  });

  it("checks what is on the screen and sends only the parts that were filled in", async () => {
    const { sent } = await open();
    const user = userEvent.setup();
    await typeMedicine(user);
    await user.type(screen.getByLabelText("Dose"), "400 mg");
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    await waitFor(() => expect(sent.checks).toHaveLength(1));
    expect(sent.checks[0]).toEqual([{ medicine: "Ibuprofen", dose: "400 mg" }]);
  });

  it("never calls 'no rule alerts' safe, and shows what the check used", async () => {
    await open();
    const user = userEvent.setup();
    await typeMedicine(user);
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    await waitFor(() => expect(screen.getByText("Check result")).toBeTruthy());
    expect(screen.getByText("No rule alerts for this patient. That is not a statement that it is safe.")).toBeTruthy();
    expect(screen.getByText("Current medicines: Warfarin")).toBeTruthy();
    expect(screen.getByText("Weight: not recorded (needed for the dose check)")).toBeTruthy();
    expect(screen.getByText("Advisory decision support. No data does not mean safe.")).toBeTruthy();
    expect(screen.queryByText(/is safe\b(?!\.)/)).toBeNull();
  });

  it("explains an alert with what to do, why, and its source; a high-risk one needs a written reason", async () => {
    const data = emptyDoctor();
    data.check = aCheck({}, [anAlert()]);
    const { sent } = await open(data);
    const user = userEvent.setup();
    await typeMedicine(user);
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    await waitFor(() => expect(screen.getAllByText("Major · Ibuprofen with warfarin").length).toBeGreaterThan(0));
    expect(screen.getAllByText("What to do: Avoid, or monitor closely.").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Why: Warfarin is on the patient's list").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Source: Demo knowledge base").length).toBeGreaterThan(0);

    const confirm = screen.getByRole("button", { name: "Confirm prescription" });
    expect(confirm).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Reason for: Ibuprofen with warfarin"), "too short");
    expect(screen.getByRole("button", { name: "Confirm prescription" })).toBeDisabled();
    await fireEvent.changeText(
      screen.getByLabelText("Reason for: Ibuprofen with warfarin"),
      "Short course, INR checked this morning, no alternative tolerated.",
    );
    await user.press(screen.getByRole("button", { name: "Confirm prescription" }));
    await waitFor(() => expect(sent.prescribed).toHaveLength(1));
    expect(sent.prescribed[0]).toMatchObject({
      items: [{ medicine: "Ibuprofen" }],
      overrides: [
        { alert_id: "interaction:warfarin+ibuprofen", justification: expect.stringContaining("INR checked") },
      ],
    });
  });

  it("confirms a prescription with no high-risk alert without asking for a reason", async () => {
    const { sent } = await open();
    const user = userEvent.setup();
    await typeMedicine(user);
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    await user.press(await screen.findByRole("button", { name: "Confirm prescription" }));
    await waitFor(() => expect(sent.prescribed).toHaveLength(1));
    expect(sent.prescribed[0]).toMatchObject({ overrides: [] });
  });

  it("makes the check out of date when a medicine changes, and will not confirm until it is checked again", async () => {
    await open();
    const user = userEvent.setup();
    await typeMedicine(user);
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    await screen.findByRole("button", { name: "Confirm prescription" });
    await user.type(screen.getByLabelText("Dose"), "200 mg");
    await waitFor(() => expect(screen.getByText(/medicines changed after the check/i)).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Confirm prescription" })).toBeNull();
    expect(screen.queryByText("Check result")).toBeNull();
  });

  it("names a medicine the check does not know", async () => {
    const data = emptyDoctor();
    const unknown = aCheck();
    unknown.items[0].resolved.known = false;
    data.check = unknown;
    await open(data);
    const user = userEvent.setup();
    await typeMedicine(user, "Zzzzol");
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    await waitFor(() => expect(screen.getByText(/not in the check's knowledge/)).toBeTruthy());
  });

  it("offers alternatives, and using one replaces the medicine and asks for a new check", async () => {
    const data = emptyDoctor();
    const withAlt = aCheck({}, [anAlert()]);
    withAlt.items[0].alternatives = [
      {
        rank: 1,
        medicine: "Paracetamol",
        use: "pain",
        reason: "No interaction with warfarin.",
        alerts: [],
        score: 0.82,
      },
    ];
    data.check = withAlt;
    await open(data);
    const user = userEvent.setup();
    await typeMedicine(user);
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    expect(await screen.findByText("No rule alert for this patient.")).toBeTruthy();
    expect(screen.getByText("Score 82 out of 100")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Use Paracetamol instead" }));
    await waitFor(() => expect(screen.getByDisplayValue("Paracetamol")).toBeTruthy());
    expect(screen.getByText("Replaces Ibuprofen.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirm prescription" })).toBeNull();
  });

  it("suggests names while typing", async () => {
    await open();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Name"), "Ibup");
    await user.press(await screen.findByRole("button", { name: "Ibuprofen" }));
    await waitFor(() => expect(screen.getByDisplayValue("Ibuprofen")).toBeTruthy());
  });

  it("adds and removes medicines", async () => {
    await open();
    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: "Add another medicine" }));
    expect(screen.getByText("Medicine 2")).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Remove medicine 2" }));
    expect(screen.queryByText("Medicine 2")).toBeNull();
  });

  it("shows the server's words when the check or the prescription is refused", async () => {
    const data = emptyDoctor();
    data.limited = ["/doctor/patients/7/medication-check"];
    await open(data);
    const user = userEvent.setup();
    await typeMedicine(user);
    await user.press(screen.getByRole("button", { name: "Check for safety" }));
    await waitFor(() => expect(screen.getByText("Too many requests. Try again in 30 seconds.")).toBeTruthy());
  });
});
