import {
  describeReading,
  pressureInput,
  sugarInput,
  toneOf,
  validatePressure,
  validateSugar,
  validateWeight,
} from "./logic";
import type { Reading } from "./types";

describe("tracker logic", () => {
  it("checks a typed blood pressure the way the server does", () => {
    expect(validatePressure("120", "80")).toBeNull();
    expect(validatePressure("", "80")).toMatch(/both numbers/);
    expect(validatePressure("12o", "80")).toMatch(/both numbers/);
    expect(validatePressure("80", "90")).toMatch(/upper number must be higher/);
    expect(validatePressure("400", "80")).toMatch(/out of range/);
  });

  it("checks sugar and weight", () => {
    expect(validateSugar("110")).toBeNull();
    expect(validateSugar("")).toMatch(/mg\/dL/);
    expect(validateSugar("5")).toMatch(/mg\/dL/);
    expect(validateWeight("64.5")).toBeNull();
    expect(validateWeight("abc")).toMatch(/kg/);
  });

  it("builds the request bodies", () => {
    expect(pressureInput("118", "76")).toEqual({ kind: "bp", systolic: 118, diastolic: 76 });
    expect(sugarInput("110", "after_meal")).toEqual({ kind: "sugar", glucose_mg_dl: 110, context: "after_meal" });
  });

  it("maps categories to badge tones and writes readings in words", () => {
    expect(toneOf({ key: "normal", label: "Normal", tone: "ok" })).toBe("success");
    expect(toneOf({ key: "crisis", label: "x", tone: "urgent" })).toBe("danger");
    expect(toneOf(null)).toBe("neutral");
    const reading = { kind: "bp", systolic: 118, diastolic: 76 } as Reading;
    expect(describeReading(reading)).toBe("118/76 mmHg");
    expect(describeReading({ kind: "sugar", glucose_mg_dl: 110 } as Reading)).toBe("110 mg/dL");
  });
});
