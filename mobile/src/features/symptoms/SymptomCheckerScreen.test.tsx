import { screen, userEvent, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";

import { aDoctor } from "@/features/care/test-backend";
import { openVisitScreen } from "@/features/visits/screens/visit-test-helpers";
import { emptyVisits } from "@/features/visits/test-backend";
import { SymptomCheckerScreen } from "./SymptomCheckerScreen";

const open = (data = emptyVisits()) => openVisitScreen(SymptomCheckerScreen, data);

async function check(text: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("What are you feeling?"), text);
  await user.press(screen.getByRole("button", { name: "Check symptoms" }));
}

describe("SymptomCheckerScreen", () => {
  it("does not send anything until a few words are written", async () => {
    const { backend } = await open();
    expect(screen.getByRole("button", { name: "Check symptoms" })).toBeDisabled();
    expect(backend.calls.filter((c) => c.path === "/symptoms/check")).toHaveLength(0);
  });

  it("shows only the emergency notice, with no doctors and no booking, for a red flag", async () => {
    const data = emptyVisits();
    data.symptom = {
      emergency: true,
      emergency_notice: "Call 1122 or go to the nearest emergency department.",
      warning_signs: ["chest pain"],
      suggestions: [],
      advisory: "Advisory only.",
    };
    await open(data);
    await check("crushing chest pain");
    await waitFor(() => expect(screen.getByText("This may be an emergency")).toBeTruthy());
    expect(screen.getByText("Call 1122 or go to the nearest emergency department.")).toBeTruthy();
    expect(screen.getByText("• chest pain")).toBeTruthy();
    expect(screen.queryByText("Who to see first")).toBeNull();
    expect(screen.queryByRole("button", { name: /book/i })).toBeNull();
  });

  it("dials 1122 from the emergency notice", async () => {
    const spy = jest.spyOn(Linking, "openURL").mockResolvedValue();
    const data = emptyVisits();
    data.symptom = {
      emergency: true,
      emergency_notice: "Call 1122 or go to the nearest emergency department.",
      warning_signs: [],
      suggestions: [],
      advisory: "",
    };
    await open(data);
    await check("cannot breathe");
    await userEvent.setup().press(await screen.findByRole("button", { name: "Call 1122" }));
    expect(spy).toHaveBeenCalledWith("tel:1122");
    spy.mockRestore();
  });

  it("suggests a kind of doctor with the words that pointed there, and the advisory", async () => {
    const data = emptyVisits();
    data.symptom = {
      emergency: false,
      emergency_notice: null,
      warning_signs: [],
      suggestions: [
        {
          specialty: "ENT Specialist",
          plain: "Looks after the ear, nose and throat.",
          matched: ["sore throat"],
          fallback: false,
          doctors: [aDoctor({ name: "Dr. Bilal Ahmed", specialty: "ENT Specialist" })],
        },
      ],
      advisory: "Advisory only, not a diagnosis.",
    };
    await open(data);
    await check("sore throat");
    await waitFor(() => expect(screen.getByText("ENT Specialist")).toBeTruthy());
    expect(screen.getByText("Because you wrote: sore throat")).toBeTruthy();
    expect(screen.getByText("Dr. Bilal Ahmed")).toBeTruthy();
    expect(screen.getByText("Advisory only, not a diagnosis.")).toBeTruthy();
    expect(screen.queryByText(/safe/i)).toBeNull();
  });

  it("says so when nothing matched and no doctor is listed", async () => {
    const data = emptyVisits();
    data.symptom = {
      emergency: false,
      emergency_notice: null,
      warning_signs: [],
      suggestions: [
        {
          specialty: "General Physician",
          plain: "First stop for most problems.",
          matched: [],
          fallback: true,
          doctors: [],
        },
      ],
      advisory: "Advisory only.",
    };
    await open(data);
    await check("I just feel odd");
    await waitFor(() => expect(screen.getByText(/general starting point/)).toBeTruthy());
    expect(screen.getByText("No approved doctor of this kind is listed right now.")).toBeTruthy();
  });

  it("shows the server's words when the check is refused", async () => {
    const data = emptyVisits();
    data.limited = ["/symptoms/check"];
    await open(data);
    await check("headache");
    await waitFor(() => expect(screen.getByText("Too many requests. Try again in 30 seconds.")).toBeTruthy());
  });
});
