import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { fakeNotifier, NOTIFICATION_BODY, NOTIFICATION_TITLE } from "../notifier";
import { emptyData } from "../test-backend";
import type { MedicationSchedule, MedicineReminder } from "../types";
import { MedicinesScreen } from "./MedicinesScreen";
import { calls, openPatientScreen } from "./screen-test-helpers";

// The phone's own clock picker, replaced by a button that picks the time written in its label.
let mockPickTime = "08:30";
jest.mock("@react-native-community/datetimepicker", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories run before imports
  const React = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ onChange }: { onChange: (event: { type: string }, date: Date) => void }) =>
      React.createElement(
        Pressable,
        {
          accessibilityRole: "button",
          accessibilityLabel: `Pick ${mockPickTime}`,
          onPress: () => {
            const [h, m] = mockPickTime.split(":").map(Number);
            onChange({ type: "set" }, new Date(2026, 11, 2, h, m));
          },
        },
        React.createElement(Text, null, "pick"),
      ),
  };
});

const medicine = (over: Partial<MedicationSchedule> = {}): MedicationSchedule => ({
  id: 1,
  patient_id: 7,
  medicine_name: "Panadol",
  dosage: "500 mg",
  instructions: "after food",
  start_date: "2026-11-01",
  end_date: null,
  status: "ACTIVE",
  created_at: "",
  ...over,
});
const dose = (over: Partial<MedicineReminder> = {}): MedicineReminder => ({
  id: 1,
  medication_id: 1,
  patient_id: 7,
  reminder_time: "2026-12-02T09:50:00Z",
  frequency: "Once",
  status: "UPCOMING",
  taken_at: null,
  skipped_at: null,
  created_at: "",
  updated_at: "",
  medication: medicine(),
  ...over,
});

describe("MedicinesScreen", () => {
  it("reminds that a reminder does not change how a medicine is taken", async () => {
    await openPatientScreen(MedicinesScreen, emptyData());
    await waitFor(() => expect(screen.getByText(/does not change how a medicine should be taken/)).toBeTruthy());
  });

  it("lists today's doses with what needs attention first, each with its status in words", async () => {
    const data = emptyData();
    data.medications = [medicine()];
    data.reminders = [dose({ id: 1, status: "TAKEN" }), dose({ id: 2, status: "DUE_NOW" })];
    await openPatientScreen(MedicinesScreen, data);
    await waitFor(() => expect(screen.getByText("Due now")).toBeTruthy());
    expect(screen.getByText("Taken")).toBeTruthy();
    const cards = screen.getAllByLabelText(/Panadol 500 mg, .*, (Due now|Taken)/);
    expect(cards[0].props.accessibilityLabel).toContain("Due now"); // the open dose is first
  });

  it("says when no doses are planned", async () => {
    await openPatientScreen(MedicinesScreen, emptyData());
    await waitFor(() => expect(screen.getByText("No doses are planned for today.")).toBeTruthy());
  });

  it("marks a dose as taken and stops its one-time phone reminder", async () => {
    const data = emptyData();
    data.medications = [medicine()];
    data.reminders = [dose({ id: 5 })];
    const notifier = fakeNotifier();
    await notifier.schedule({
      when: new Date(),
      repeat: "once",
      data: { medicationId: 1, reminderId: 5, label: "Panadol 500 mg", time: "09:50", repeat: "once" },
    });
    const backend = await openPatientScreen(MedicinesScreen, data, { notifier });
    await userEvent.setup().press(await screen.findByRole("button", { name: "I took it" }));
    await waitFor(() => expect(calls(backend, "PATCH", "/patient/medicine-reminders/5/mark-taken")).toHaveLength(1));
    await waitFor(() => expect(screen.getByText("Taken")).toBeTruthy());
    expect(await notifier.list()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "I took it" })).toBeNull(); // no second tap on a dealt-with dose
  });

  it("skips a dose", async () => {
    const data = emptyData();
    data.medications = [medicine()];
    data.reminders = [dose({ id: 6 })];
    const backend = await openPatientScreen(MedicinesScreen, data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Skip" }));
    await waitFor(() => expect(calls(backend, "PATCH", "/patient/medicine-reminders/6/skip")).toHaveLength(1));
    await waitFor(() => expect(screen.getByText("Skipped")).toBeTruthy());
  });

  describe("adding a reminder", () => {
    // The phone's time picker is replaced by typing, as on the web preview (Platform.OS is "web" there).
    async function chooseMedicineAndTime(user: ReturnType<typeof userEvent.setup>, time: string) {
      mockPickTime = time;
      await user.press(await screen.findByRole("button", { name: "Panadol 500 mg" }));
      await user.press(screen.getByRole("button", { name: /^Time/ }));
      await user.press(await screen.findByRole("button", { name: `Pick ${time}` }));
    }

    it("needs a medicine and a time", async () => {
      const data = emptyData();
      data.medications = [medicine()];
      const backend = await openPatientScreen(MedicinesScreen, data);
      await userEvent.setup().press(await screen.findByRole("button", { name: "Save reminder" }));
      expect(screen.getByText("Choose the medicine.")).toBeTruthy();
      expect(screen.getByText("Choose a time.")).toBeTruthy();
      expect(calls(backend, "POST", "/patient/medicine-reminders")).toHaveLength(0);
    });

    it("saves the dose on the server and rings on this phone, with a lock-screen text that names no medicine", async () => {
      const data = emptyData();
      data.medications = [medicine()];
      const notifier = fakeNotifier();
      const backend = await openPatientScreen(MedicinesScreen, data, { notifier });
      const user = userEvent.setup();
      await chooseMedicineAndTime(user, "08:30");
      await user.press(screen.getByRole("button", { name: "Save reminder" }));
      await waitFor(() => expect(calls(backend, "POST", "/patient/medicine-reminders")).toHaveLength(1));
      const sent = calls(backend, "POST", "/patient/medicine-reminders")[0].body as {
        medicationId: number;
        reminderTime: string;
        frequency: string;
      };
      expect(sent.medicationId).toBe(1);
      expect(new Date(sent.reminderTime).getTime()).toBeGreaterThan(Date.now()); // always in the future
      expect(sent.frequency).toBe("Once");
      await waitFor(() =>
        expect(screen.getByText("Reminder saved. This phone will ring at the chosen time.")).toBeTruthy(),
      );
      const [scheduled] = [...notifier.scheduled.values()];
      expect(scheduled.repeat).toBe("once");
      expect(scheduled.data).toMatchObject({ medicationId: 1, label: "Panadol 500 mg", time: "08:30" });
      // What the lock screen shows is fixed text: no medicine name, no dose.
      expect(`${NOTIFICATION_TITLE} ${NOTIFICATION_BODY}`).not.toMatch(/panadol|mg/i);
      await waitFor(() => expect(screen.getByText("Ringing on this phone")).toBeTruthy());
    });

    it("sets a daily reminder that repeats on this phone", async () => {
      const data = emptyData();
      data.medications = [medicine()];
      const notifier = fakeNotifier();
      await openPatientScreen(MedicinesScreen, data, { notifier });
      const user = userEvent.setup();
      await chooseMedicineAndTime(user, "21:00");
      await user.press(screen.getByRole("radio", { name: "Every day" }));
      await user.press(screen.getByRole("button", { name: "Save reminder" }));
      await waitFor(() => expect([...notifier.scheduled.values()]).toHaveLength(1));
      expect([...notifier.scheduled.values()][0].repeat).toBe("daily");
    });

    it("still saves the dose when notifications are off, and says this phone will not ring", async () => {
      const data = emptyData();
      data.medications = [medicine()];
      const notifier = fakeNotifier({ permission: "denied" });
      const backend = await openPatientScreen(MedicinesScreen, data, { notifier });
      const user = userEvent.setup();
      await chooseMedicineAndTime(user, "08:30");
      await user.press(screen.getByRole("button", { name: "Save reminder" }));
      await waitFor(() => expect(screen.getByText(/this phone will not ring/)).toBeTruthy());
      expect(calls(backend, "POST", "/patient/medicine-reminders")).toHaveLength(1);
      expect(notifier.scheduled.size).toBe(0);
    });

    it("asks to add a medicine first when there is none", async () => {
      await openPatientScreen(MedicinesScreen, emptyData());
      await waitFor(() => expect(screen.getByText("Add a medicine first, then set a reminder for it.")).toBeTruthy());
    });

    it("lets the person stop a reminder that rings on this phone", async () => {
      const data = emptyData();
      data.medications = [medicine()];
      const notifier = fakeNotifier();
      await notifier.schedule({
        when: new Date(),
        repeat: "daily",
        data: { medicationId: 1, reminderId: 9, label: "Panadol 500 mg", time: "21:00", repeat: "daily" },
      });
      await openPatientScreen(MedicinesScreen, data, { notifier });
      await userEvent.setup().press(await screen.findByRole("button", { name: "Stop this reminder" }));
      await waitFor(() => expect(notifier.scheduled.size).toBe(0));
      await waitFor(() => expect(screen.queryByText("Ringing on this phone")).toBeNull());
    });
  });

  describe("medicines", () => {
    it("lists current medicines first and finished ones separately", async () => {
      const data = emptyData();
      data.medications = [
        medicine({ id: 1, medicine_name: "Panadol" }),
        medicine({ id: 2, medicine_name: "Augmentin", end_date: "2026-01-10" }),
      ];
      await openPatientScreen(MedicinesScreen, data);
      await waitFor(() => expect(screen.getByText("Finished")).toBeTruthy());
      expect(screen.getAllByText("Panadol 500 mg")).toHaveLength(2); // as a choice for a reminder and in the list
      expect(screen.getAllByText("Augmentin 500 mg")).toHaveLength(1); // finished: in the list only, not a choice for a reminder
    });

    it("adds a medicine: checks the fields, then sends them", async () => {
      const backend = await openPatientScreen(MedicinesScreen, emptyData());
      const user = userEvent.setup();
      await user.press(await screen.findByRole("button", { name: "Add a medicine" }));
      await user.press(screen.getByRole("button", { name: "Save medicine" }));
      expect(screen.getByText("Enter the name of the medicine.")).toBeTruthy();
      expect(screen.getByText("Enter the dose, for example 500 mg.")).toBeTruthy();
      await user.type(screen.getByLabelText("Medicine name"), "Brufen");
      await user.type(screen.getByLabelText("Dose"), "400 mg");
      await user.press(screen.getByRole("button", { name: "Save medicine" }));
      await waitFor(() => expect(calls(backend, "POST", "/patient/medications")).toHaveLength(1));
      expect(calls(backend, "POST", "/patient/medications")[0].body).toMatchObject({
        medicineName: "Brufen",
        dosage: "400 mg",
        instructions: null,
        endDate: null,
      });
      await waitFor(() => expect(screen.getAllByText("Brufen 400 mg")).toHaveLength(2));
    });
  });
});
