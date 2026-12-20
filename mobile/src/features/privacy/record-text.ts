import { formatDay } from "@/features/health/format";
import type { BodySummary, HealthEntry, MedicationSchedule } from "@/features/health/types";

const KINDS: [HealthEntry["kind"], string][] = [
  ["allergy", "Allergies"],
  ["chronic_condition", "Long-term conditions"],
  ["diagnosis", "Diagnoses"],
  ["family_history", "Family history"],
];

/** The record as plain lines. Missing things say "not recorded"; nothing is guessed. */
export function buildRecordText(input: {
  name: string;
  entries: HealthEntry[];
  body: BodySummary | null;
  medicines: MedicationSchedule[];
  today: string;
}): string {
  const lines = [`Health record: ${input.name}`, `Printed ${input.today}`, ""];
  for (const [kind, title] of KINDS) {
    const rows = input.entries.filter((e) => e.kind === kind && e.status === "active");
    lines.push(title);
    if (rows.length === 0) lines.push("  not recorded");
    for (const e of rows)
      lines.push(
        `  - ${e.name}${e.severity ? ` (${e.severity})` : ""}${e.since ? `, since ${formatDay(e.since)}` : ""}`,
      );
    lines.push("");
  }
  lines.push("Body measurements");
  const { weight, height, bmi } = input.body ?? { weight: null, height: null, bmi: null };
  lines.push(`  Weight: ${weight ? `${weight.value} kg (${formatDay(weight.measured_on)})` : "not recorded"}`);
  lines.push(`  Height: ${height ? `${height.value} cm (${formatDay(height.measured_on)})` : "not recorded"}`);
  lines.push(`  BMI: ${bmi ?? "not recorded"}`);
  lines.push("", "Medicines");
  const active = input.medicines.filter((m) => m.status.toLowerCase() === "active");
  if (active.length === 0) lines.push("  not recorded");
  for (const m of active) lines.push(`  - ${m.medicine_name}, ${m.dosage}`);
  lines.push("", "Made by Nora MedLink. Not a medical document: check details with your doctor.");
  return lines.join("\n");
}
