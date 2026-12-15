import type { BadgeTone } from "@/components/ui/badge";

/** The five safety statuses the backend gives an option, as a badge tone. Only "No rule triggered" is calm. */
export function safetyTone(status: string): BadgeTone {
  switch (status) {
    case "contraindication_detected":
      return "danger";
    case "interaction_warning":
    case "review_required":
      return "warning";
    case "insufficient_information":
      return "info";
    default:
      return "success";
  }
}

export const CLEAR_STATUS = "no_rule_triggered";

export const SYMPTOM_SEVERITIES = ["mild", "moderate", "severe"] as const;

/** Extra answers a record does not hold. Left empty they are "not entered", never a negative answer. */
export type AssessmentField =
  | { key: string; label: string; type: "yesno" }
  | { key: string; label: string; type: "number"; min: number; max: number }
  | { key: string; label: string; type: "choice"; options: [string, string][] };

export const ASSESSMENT_FIELDS: AssessmentField[] = [
  { key: "family_origin", label: "Family origin (blood pressure choices)", type: "choice", options: [["black_african_or_african_caribbean", "Black African or African-Caribbean"], ["other", "Other"]] },
  { key: "ace_inhibitor_not_tolerated", label: "ACE inhibitor not tolerated", type: "yesno" },
  { key: "ccb_not_tolerated", label: "Calcium-channel blocker not tolerated", type: "yesno" },
  { key: "metformin_not_tolerated", label: "Metformin not tolerated", type: "yesno" },
  { key: "first_choice_failed_or_unsuitable", label: "First choice failed or unsuitable", type: "yesno" },
  { key: "complicated_uti", label: "Complicated urinary infection", type: "yesno" },
  { key: "fever", label: "Fever", type: "yesno" },
  { key: "serious_illness_signs", label: "Signs of serious illness", type: "yesno" },
  { key: "severe_systemic_infection", label: "Severe systemic infection", type: "yesno" },
  { key: "suppurative_complications", label: "Suppurative complications", type: "yesno" },
  { key: "gi_bleeding", label: "Gastrointestinal bleeding", type: "yesno" },
  { key: "clarithromycin_exposure", label: "Clarithromycin taken in the past year", type: "yesno" },
  { key: "fever_pain", label: "FeverPAIN score (0 to 5)", type: "number", min: 0, max: 5 },
  { key: "centor", label: "Centor score (0 to 4)", type: "number", min: 0, max: 4 },
  { key: "h_pylori", label: "H. pylori test", type: "choice", options: [["positive", "Positive"], ["negative", "Negative"], ["not_tested", "Not tested"]] },
  { key: "ppi_response", label: "Response to a proton pump inhibitor", type: "choice", options: [["adequate", "Adequate"], ["inadequate", "Inadequate"]] },
];
