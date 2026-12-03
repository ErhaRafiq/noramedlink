import type { Doctor } from "@/features/care/types";

/** Shapes of POST /symptoms/check (backend/schemas.py). */
export type SpecialtySuggestion = {
  specialty: string;
  plain: string;
  matched: string[];
  fallback: boolean;
  doctors: Doctor[];
};

export type SymptomCheck = {
  emergency: boolean;
  emergency_notice: string | null;
  warning_signs: string[];
  suggestions: SpecialtySuggestion[];
  advisory: string;
};
