import type { BadgeTone } from "@/components/ui/Badge";

/**
 * Words for a report's validation status. SAFE only means that no fixed rule raised an alert, so it is never shown as
 * "safe" (AGENTS.md section 6). The same wording as the website (lib/patient-dashboard.ts).
 */
export function validationLabel(status: string | null | undefined): { label: string; tone: BadgeTone } {
  switch ((status ?? "").toUpperCase()) {
    case "HIGH_RISK":
      return { label: "High risk", tone: "danger" };
    case "CAUTION":
      return { label: "Caution", tone: "warning" };
    case "SAFE":
      return { label: "No rule alerts", tone: "neutral" };
    default:
      return { label: "Not validated", tone: "neutral" };
  }
}

const OCR: Record<string, { label: string; tone: BadgeTone }> = {
  COMPLETED: { label: "Read", tone: "success" },
  REVIEWED: { label: "Checked by you", tone: "success" },
  NEEDS_REVIEW: { label: "Please check the text", tone: "warning" },
  FAILED: { label: "Could not be read", tone: "danger" },
  PENDING: { label: "Reading…", tone: "info" },
};

export function readingLabel(status: string | null | undefined): { label: string; tone: BadgeTone } {
  return (
    OCR[(status ?? "").toUpperCase()] ?? {
      label: (status ?? "unknown").replaceAll("_", " ").toLowerCase(),
      tone: "neutral",
    }
  );
}

export const STATUS_FILTERS: { value: "" | "SAFE" | "CAUTION" | "HIGH_RISK" | "NOT_VALIDATED"; label: string }[] = [
  { value: "", label: "All" },
  { value: "HIGH_RISK", label: "High risk" },
  { value: "CAUTION", label: "Caution" },
  { value: "SAFE", label: "No rule alerts" },
  { value: "NOT_VALIDATED", label: "Not validated" },
];

const AI_NAMES: Record<string, string> = { gemini: "Gemini", openai: "OpenAI", groq: "Groq" };

/** Who wrote a summary: an AI model (shown with its note) or the app's fixed rules. Unknown counts as rules. */
export function summaryOrigin(source: string | null | undefined) {
  const ai = source ? AI_NAMES[source] : undefined;
  return ai
    ? {
        aiWritten: true,
        label: `AI-generated summary (${ai})`,
        note: "Written by an AI model from your report text. It can make mistakes. It is advisory and not a diagnosis. Check it with your doctor.",
      }
    : {
        aiWritten: false,
        label: "Summary built by fixed rules",
        note: "Built by fixed rules from the report text, not by AI. Advisory only; this is not a diagnosis. Verify with a clinician.",
      };
}

/** An alert in everyday words when there is one, else the clinical wording. */
export function warningText(warning: { patient_message?: string; message: string }): string {
  return warning.patient_message?.trim() || warning.message;
}

export const POSITION: Record<string, { label: string; tone: BadgeTone }> = {
  above: { label: "Higher than the usual range", tone: "warning" },
  below: { label: "Lower than the usual range", tone: "warning" },
  within: { label: "Inside the usual range", tone: "success" },
  unknown: { label: "No usual range to compare", tone: "neutral" },
  unreadable: { label: "Could not be read", tone: "neutral" },
};
