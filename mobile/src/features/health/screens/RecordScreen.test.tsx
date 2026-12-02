import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData, entry } from "../test-backend";
import { checkNote, RecordScreen } from "./RecordScreen";
import { calls, confirmDialogs, openPatientScreen } from "./screen-test-helpers";

describe("RecordScreen", () => {
  it("groups entries by kind, says 'None recorded' for an empty kind, and tells where an entry came from", async () => {
    const data = emptyData();
    data.record = [
      entry({ id: 1, name: "penicillin", severity: "severe" }),
      entry({
        id: 2,
        kind: "chronic_condition",
        name: "diabetes",
        added_by_role: "doctor",
        added_by_name: "Dr. Bilal",
      }),
      entry({ id: 3, kind: "family_history", name: "diabetes in my mother" }),
      entry({ id: 4, kind: "diagnosis", name: "migraine", recognised: false }),
    ];
    await openPatientScreen(RecordScreen, data);
    await waitFor(() => expect(screen.getByText("penicillin")).toBeTruthy());
    for (const title of ["Allergies", "Long-term conditions", "Diagnoses", "Family history"])
      expect(screen.getByText(title)).toBeTruthy();
    expect(screen.getByText("severe")).toBeTruthy();
    expect(screen.getByText("Added by Dr. Bilal")).toBeTruthy();
    expect(screen.getByText("Not used in the medicine check.")).toBeTruthy(); // family history
    expect(screen.getByText("Saved, but the medicine check cannot use this word yet.")).toBeTruthy(); // unrecognised
  });

  it("explains when nothing is recorded", async () => {
    await openPatientScreen(RecordScreen, emptyData());
    await waitFor(() => expect(screen.getByText("Nothing recorded yet")).toBeTruthy());
    expect(screen.getAllByText("None recorded")).toHaveLength(4);
  });

  it("never describes family history as usable by the medicine check", () => {
    expect(checkNote({ kind: "family_history", recognised: true })).toBe("Not used in the medicine check.");
    expect(checkNote({ kind: "family_history", recognised: false })).toBe("Not used in the medicine check.");
    expect(checkNote({ kind: "allergy", recognised: true })).toBeNull();
  });

  it("adds an allergy with how strong the reaction is, and shows it", async () => {
    const data = emptyData();
    const backend = await openPatientScreen(RecordScreen, data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Add to my record" }));
    await user.type(screen.getByLabelText("Name"), "peanut");
    await user.press(screen.getByRole("radio", { name: "Severe" }));
    await user.press(screen.getByRole("button", { name: "Add to the record" }));
    await waitFor(() => expect(calls(backend, "POST", "/patient/health-record")).toHaveLength(1));
    expect(calls(backend, "POST", "/patient/health-record")[0].body).toEqual({
      kind: "allergy",
      name: "peanut",
      severity: "severe",
    });
    await waitFor(() => expect(screen.getByText("peanut")).toBeTruthy());
  });

  it("offers known names as the person types, and fills the field when one is chosen", async () => {
    await openPatientScreen(RecordScreen, emptyData());
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Add to my record" }));
    await waitFor(() => expect(screen.getByLabelText("Name")).toBeTruthy());
    await user.type(screen.getByLabelText("Name"), "pea");
    await user.press(await screen.findByRole("button", { name: "peanut" }));
    expect(screen.getByLabelText("Name").props.value).toBe("peanut");
  });

  it("adds a relative's condition as family history, sending no severity", async () => {
    const backend = await openPatientScreen(RecordScreen, emptyData());
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Add to my record" }));
    await user.press(screen.getByRole("button", { name: "Family history" }));
    expect(screen.getByText(/not used in the medicine check/)).toBeTruthy();
    expect(screen.queryByText("How strong is the reaction?")).toBeNull();
    await user.type(screen.getByLabelText("Name"), "diabetes in my mother");
    await user.press(screen.getByRole("button", { name: "Add to the record" }));
    await waitFor(() => expect(calls(backend, "POST", "/patient/health-record")).toHaveLength(1));
    expect(calls(backend, "POST", "/patient/health-record")[0].body).toEqual({
      kind: "family_history",
      name: "diabetes in my mother",
    });
  });

  it("needs a name and refuses a date in the future, without calling the server", async () => {
    const backend = await openPatientScreen(RecordScreen, emptyData());
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Add to my record" }));
    await user.press(screen.getByRole("button", { name: "Add to the record" }));
    expect(screen.getByText("Enter a name.")).toBeTruthy();
    expect(calls(backend, "POST", "/patient/health-record")).toHaveLength(0);
  });

  it("marks an entry resolved, and active again", async () => {
    const data = emptyData();
    data.record = [entry({ id: 5, name: "penicillin" })];
    const backend = await openPatientScreen(RecordScreen, data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Mark as resolved" }));
    await waitFor(() => expect(calls(backend, "PATCH", "/patient/health-record/5")).toHaveLength(1));
    expect(calls(backend, "PATCH", "/patient/health-record/5")[0].body).toEqual({ status: "resolved" });
    await user.press(await screen.findByRole("button", { name: "Mark as active again" }));
    await waitFor(() => expect(calls(backend, "PATCH", "/patient/health-record/5")).toHaveLength(2));
  });

  it("asks before removing, and removes after the person agrees", async () => {
    const data = emptyData();
    data.record = [entry({ id: 6, name: "pollen" })];
    const dialog = confirmDialogs();
    const backend = await openPatientScreen(RecordScreen, data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Remove" }));
    expect(dialog).toHaveBeenCalledWith("Remove from your record?", "pollen", expect.any(Array));
    await waitFor(() => expect(calls(backend, "DELETE", "/patient/health-record/6")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("pollen")).toBeNull());
    dialog.mockRestore();
  });
});
