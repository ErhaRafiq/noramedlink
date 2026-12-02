/** Shapes of the report endpoints (backend/schemas.py). The website's lib/types.ts has the same ones. */

export type ValidationStatus = "SAFE" | "CAUTION" | "HIGH_RISK" | "NOT_VALIDATED";

export type RuleWarning = {
  code: string;
  severity: "SAFE" | "CAUTION" | "HIGH_RISK" | string;
  message: string;
  evidence?: string;
  /** The same alert in everyday words, for patients (the clinical message is for doctors). */
  patient_message?: string;
};

export type ConditionMentioned = { name: string; plain: string; chronic: boolean };

export type UncertainValue = { page?: number | null; line: string; text: string; score: number };

export type Report = {
  id: number;
  title: string;
  original_file_name: string;
  department_name: string;
  department_slug: string;
  /** A short-lived signed link, relative to the API address (or an embedded data: image). */
  file_access_url: string | null;
  file_type: string;
  extracted_text: string | null;
  summary: string | null;
  patient_summary: string | null;
  /** Who wrote patient_summary: "gemini", "openai", "groq" or "rule_based". */
  patient_summary_source: string | null;
  summary_source: string;
  upload_date: string;
  updated_at: string;
  ocr_status: string;
  ocr_confidence: number | null;
  validation_status: ValidationStatus | string;
  rule_warnings: RuleWarning[];
  conditions_mentioned: ConditionMentioned[];
  structured_data_json: {
    uncertain_values?: UncertainValue[];
    error?: string;
    text_edited_by_patient?: boolean;
    [key: string]: unknown;
  };
};

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

export type DepartmentTile = {
  id: number;
  name: string;
  slug: string;
  total_reports: number;
  latest_upload_date: string | null;
};

export type HealthFlagReport = {
  report_id: number;
  report_title: string;
  upload_date: string;
  severity: "HIGH_RISK" | "CAUTION";
  messages: string[];
};

export type HealthFlags = {
  reports: HealthFlagReport[];
  high_risk_reports: number;
  conditions_mentioned: (ConditionMentioned & { report_ids: number[] })[];
};

export type ExplainPosition = "above" | "below" | "within" | "unknown" | "unreadable";

export type ExplainResult = {
  key: string;
  name: string;
  medical_name: string;
  printed: string | null;
  report_mark: "high" | "low" | null;
  what_it_is: string | null;
  position: ExplainPosition;
  range_text: string | null;
  where: string;
  meaning: string | null;
  urgent: boolean;
  urgent_note: string | null;
  note: string | null;
  gauge: { min: number; max: number; low: number | null; high: number | null; value: number } | null;
};

export type Explanation = {
  readable: boolean;
  headline: string;
  attention: { text: string; urgent: boolean }[];
  results: ExplainResult[];
  insights: { title: string; text: string }[];
  conditions: { name: string; medical_name: string; chronic: boolean; explain: string | null }[];
  medicines: { name: string; details: string | null; stopped: boolean }[];
  glossary: { term: string; plain: string; explain: string }[];
  questions: string[];
  suggestions: string[];
  disclaimer: string;
};

export type AskTurn = { role: "patient" | "assistant"; text: string };

export type Answer = {
  answer: string;
  source: string;
  intent: string;
  emergency: boolean;
  topics: string[];
  followups: string[];
  disclaimer: string;
};

export type ReportFilters = { q: string; department: string; status: ValidationStatus | "" };
