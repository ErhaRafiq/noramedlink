import { bodyPayload, toKg, validateBody, type BodyForm } from "./body";
import { firstName, formatDay } from "./format";
import {
  isCurrent,
  medicationPayload,
  nextOccurrence,
  sortReminders,
  validateMedication,
  validateReminder,
} from "./reminders";
import type { MedicineReminder, PatientVitals } from "./types";
import { latestVitals, parsePressure, parseSugar, validateVitals, vitalsPayload, vitalsTrend } from "./vitals";

const TODAY = new Date(2026, 11, 2, 10, 0);

describe("vitals", () => {
  it("reads blood pressure and sugar the way the backend does", () => {
    expect(parsePressure("120/80 mmHg")).toEqual([120, 80]);
    expect(parsePressure("120 / 80")).toEqual([120, 80]);
    expect(parsePressure("high")).toBeNull();
    expect(parseSugar("95 mg/dL")).toBe(95);
    expect(parseSugar("5.6")).toBeNull(); // one digit is not a mg/dL reading
    expect(parseSugar("n/a")).toBeNull();
  });

  it("accepts a plausible reading and writes it as 120/80 and 95", () => {
    const form = { systolic: "120", diastolic: "80", sugar: "95" };
    expect(validateVitals(form)).toEqual({});
    expect(vitalsPayload(form)).toEqual({ blood_pressure: "120/80", sugar_level: "95" });
  });

  it.each([
    [{ systolic: "", diastolic: "80", sugar: "95" }, "systolic"],
    [{ systolic: "1200", diastolic: "80", sugar: "95" }, "systolic"],
    [{ systolic: "120", diastolic: "abc", sugar: "95" }, "diastolic"],
    [{ systolic: "80", diastolic: "120", sugar: "95" }, "diastolic"],
    [{ systolic: "120", diastolic: "80", sugar: "" }, "sugar"],
    [{ systolic: "120", diastolic: "80", sugar: "5" }, "sugar"],
    [{ systolic: "120", diastolic: "80", sugar: "9999" }, "sugar"],
  ])("rejects a typing mistake: %j", (form, field) => {
    expect(validateVitals(form)).toHaveProperty(field);
  });

  it("never judges a value: a very high but possible reading is accepted without comment", () => {
    expect(validateVitals({ systolic: "210", diastolic: "120", sugar: "400" })).toEqual({});
  });

  it("builds a trend oldest first, from the readings that can be read", () => {
    const history: PatientVitals[] = [
      { id: 2, user_id: 1, blood_pressure: "130/85", sugar_level: "110", created_at: "2026-11-20T08:00:00Z" },
      { id: 1, user_id: 1, blood_pressure: "120/80", sugar_level: "95", created_at: "2026-11-10T08:00:00Z" },
      { id: 3, user_id: 1, blood_pressure: "unreadable", sugar_level: "x", created_at: "2026-11-25T08:00:00Z" },
    ];
    const trend = vitalsTrend(history);
    expect(trend.map((p) => p.systolic)).toEqual([120, 130, null]);
    expect(trend[0].sugar).toBe(95);
    expect(latestVitals(history)?.id).toBe(3);
    expect(latestVitals([])).toBeNull();
  });
});

describe("body", () => {
  const base: BodyForm = { weight: "70", unit: "kg", height: "175", date: "" };

  it("accepts a weight, a height or both, and nothing else", () => {
    expect(validateBody(base, TODAY)).toEqual({});
    expect(validateBody({ ...base, height: "" }, TODAY)).toEqual({});
    expect(validateBody({ ...base, weight: "" }, TODAY)).toEqual({});
    expect(validateBody({ ...base, weight: "", height: "" }, TODAY).form).toBe("Enter a weight, a height, or both.");
  });

  it("converts pounds and checks the range in kilograms", () => {
    expect(toKg(154, "lb")).toBe(69.85);
    expect(validateBody({ ...base, weight: "154", unit: "lb" }, TODAY)).toEqual({});
    expect(validateBody({ ...base, weight: "1", unit: "kg" }, TODAY)).toHaveProperty("weight");
    expect(validateBody({ ...base, weight: "400", unit: "kg" }, TODAY)).toHaveProperty("weight");
    expect(validateBody({ ...base, weight: "abc" }, TODAY)).toHaveProperty("weight");
  });

  it("checks the height range and a decimal comma", () => {
    expect(validateBody({ ...base, height: "30" }, TODAY)).toHaveProperty("height");
    expect(validateBody({ ...base, height: "260" }, TODAY)).toHaveProperty("height");
    expect(validateBody({ ...base, weight: "70,5" }, TODAY)).toEqual({});
    expect(bodyPayload({ ...base, weight: "70,5" }).weight).toBe(70.5);
  });

  it("does not accept a future date", () => {
    expect(validateBody({ ...base, date: "2026-12-03" }, TODAY)).toHaveProperty("date");
    expect(validateBody({ ...base, date: "2026-12-02" }, TODAY)).toEqual({});
  });

  it("sends only what was entered", () => {
    expect(bodyPayload({ weight: "70", unit: "lb", height: "", date: "" })).toEqual({ weight: 70, weight_unit: "lb" });
    expect(bodyPayload({ weight: "", unit: "kg", height: "170", date: "2026-11-30" })).toEqual({
      height_cm: 170,
      measured_on: "2026-11-30",
    });
  });
});

describe("reminders and medicines", () => {
  it("finds the next time the clock reads HH:MM", () => {
    expect(nextOccurrence("14:30", TODAY)?.getHours()).toBe(14);
    expect(nextOccurrence("14:30", TODAY)?.getDate()).toBe(2); // later today
    expect(nextOccurrence("09:00", TODAY)?.getDate()).toBe(3); // already past: tomorrow
    expect(nextOccurrence("10:00", TODAY)?.getDate()).toBe(3); // right now counts as past
    expect(nextOccurrence("25:00", TODAY)).toBeNull();
    expect(nextOccurrence("9:00", TODAY)).toBeNull();
  });

  it("needs a medicine and a time", () => {
    expect(validateReminder({ medicationId: null, time: "", repeat: "once" }, TODAY)).toEqual({
      medicationId: "Choose the medicine.",
      time: "Choose a time.",
    });
    expect(validateReminder({ medicationId: 3, time: "08:00", repeat: "daily" }, TODAY)).toEqual({});
  });

  it("checks a medicine's fields and that the last day is not before the first", () => {
    const ok = { medicineName: "Panadol", dosage: "500 mg", instructions: "", startDate: "2026-12-01", endDate: "" };
    expect(validateMedication(ok)).toEqual({});
    expect(validateMedication({ ...ok, medicineName: " ", dosage: "" })).toEqual({
      medicineName: "Enter the name of the medicine.",
      dosage: "Enter the dose, for example 500 mg.",
    });
    expect(validateMedication({ ...ok, endDate: "2026-11-30" }).endDate).toContain("before");
    expect(medicationPayload({ ...ok, instructions: " after food " })).toMatchObject({
      instructions: "after food",
      endDate: null,
    });
  });

  it("knows which medicines are current", () => {
    const med = (end: string | null, status = "ACTIVE") => ({
      id: 1,
      patient_id: 1,
      medicine_name: "x",
      dosage: "y",
      instructions: null,
      start_date: "2026-01-01",
      end_date: end,
      status,
      created_at: "",
    });
    expect(isCurrent(med(null), "2026-12-02")).toBe(true);
    expect(isCurrent(med("2026-12-02"), "2026-12-02")).toBe(true);
    expect(isCurrent(med("2026-12-01"), "2026-12-02")).toBe(false);
    expect(isCurrent(med(null, "COMPLETED"), "2026-12-02")).toBe(false);
  });

  it("lists what needs attention first", () => {
    const r = (id: number, status: string, time: string): MedicineReminder => ({
      id,
      medication_id: 1,
      patient_id: 1,
      reminder_time: time,
      frequency: "Once",
      status,
      taken_at: null,
      skipped_at: null,
      created_at: "",
      updated_at: "",
    });
    const sorted = sortReminders([
      r(1, "TAKEN", "2026-12-02T06:00:00Z"),
      r(2, "UPCOMING", "2026-12-02T20:00:00Z"),
      r(3, "DUE_NOW", "2026-12-02T09:50:00Z"),
      r(4, "UPCOMING", "2026-12-02T14:00:00Z"),
    ]);
    expect(sorted.map((x) => x.id)).toEqual([3, 4, 2, 1]);
  });
});

describe("format", () => {
  it("writes days like the website and says 'not recorded' for nothing", () => {
    expect(formatDay("2026-04-30")).toBe("30 Apr 2026");
    expect(formatDay(null)).toBe("not recorded");
    expect(formatDay("garbage")).toBe("not recorded");
  });

  it("greets by first name and ignores a leading tag such as [DEMO]", () => {
    expect(firstName("Aisha Khan")).toBe("Aisha");
    expect(firstName("[DEMO] Danish Rajput")).toBe("Danish");
    expect(firstName("  [DEMO]  [TEST] Sara  ")).toBe("Sara");
    expect(firstName("Madonna")).toBe("Madonna");
    expect(firstName("[DEMO]")).toBe("[DEMO]"); // nothing else to use
  });
});
