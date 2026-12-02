import type { Answer } from "@/test-utils";
import type { ExtraRoutes } from "@/features/health/test-backend";
import type { Answer as AskAnswer, DepartmentTile, Explanation, HealthFlags, Report } from "./types";

export const DEPARTMENTS: DepartmentTile[] = [
  { id: 1, name: "General", slug: "general", total_reports: 0, latest_upload_date: null },
  { id: 2, name: "Heart", slug: "heart", total_reports: 0, latest_upload_date: null },
  { id: 3, name: "Blood tests", slug: "blood", total_reports: 0, latest_upload_date: null },
];

export function aReport(over: Partial<Report> = {}): Report {
  return {
    id: 1,
    title: "Blood test, March",
    original_file_name: "blood.jpg",
    department_name: "Blood tests",
    department_slug: "blood",
    file_access_url: "files/7/blood/abc.jpg?exp=9999999999&uid=7&sig=ok",
    file_type: "jpg",
    extracted_text: "Hemoglobin 13.2 g/dL",
    summary: "Your blood count looks within the usual range.",
    patient_summary: null,
    patient_summary_source: null,
    summary_source: "rule_based",
    upload_date: "2026-11-20T10:00:00Z",
    updated_at: "2026-11-20T10:00:00Z",
    ocr_status: "COMPLETED",
    ocr_confidence: 0.92,
    validation_status: "SAFE",
    rule_warnings: [],
    conditions_mentioned: [],
    structured_data_json: {},
    ...over,
  };
}

export function anExplanation(over: Partial<Explanation> = {}): Explanation {
  return {
    readable: true,
    headline: "This is a blood count. Most results are inside the usual range.",
    attention: [],
    results: [
      {
        key: "hemoglobin",
        name: "Hemoglobin",
        medical_name: "Hb",
        printed: "13.2 g/dL",
        report_mark: null,
        what_it_is: "The protein in red blood cells that carries oxygen.",
        position: "within",
        range_text: "12 - 16",
        where: "13.2 g/dL is inside the usual range of 12 to 16.",
        meaning: null,
        urgent: false,
        urgent_note: null,
        note: null,
        gauge: { min: 8, max: 20, low: 12, high: 16, value: 13.2 },
      },
    ],
    insights: [],
    conditions: [],
    medicines: [],
    glossary: [{ term: "Hb", plain: "hemoglobin", explain: "Carries oxygen in the blood." }],
    questions: ["Should I repeat this test?"],
    suggestions: ["What does hemoglobin do?"],
    disclaimer: "This explanation is written by a computer program from your report. It is not medical advice.",
    ...over,
  };
}

export type ReportsData = {
  reports: Report[];
  explanations: Record<number, Explanation>;
  flags: HealthFlags;
  answer: AskAnswer;
  /** Paths that answer with a server error. */
  failing: string[];
  /** Paths that answer 429, to test the rate limit message. */
  limited: string[];
};

export function emptyReports(): ReportsData {
  return {
    reports: [],
    explanations: {},
    flags: { reports: [], high_risk_reports: 0, conditions_mentioned: [] },
    answer: {
      answer: "Hemoglobin carries oxygen in your blood.",
      source: "rules",
      intent: "explain",
      emergency: false,
      topics: [],
      followups: ["What is a normal level?"],
      disclaimer: "Advisory only.",
    },
    failing: [],
    limited: [],
  };
}

/** The report endpoints, in memory. `asked` and `uploads` record what the app sent. */
export function reportRoutes(data: ReportsData) {
  const asked: { question: string; topic?: string; history: unknown[] }[] = [];
  const uploads: Record<string, unknown>[] = [];
  let nextId = 500;

  const extra: ExtraRoutes = (method, path, body, query) => {
    if (!path.startsWith("/patient/reports") && path !== "/patient/health-flags") return null;
    if (data.failing.includes(path)) return { status: 500, body: { detail: "boom" } } as Answer;
    if (data.limited.includes(path))
      return { status: 429, body: { detail: "Too many requests. Try again in 30 seconds." } };
    const ok = (b: unknown, status = 200): Answer => ({ status, body: b });
    const b = (body ?? {}) as Record<string, unknown>;

    if (path === "/patient/health-flags") return ok(data.flags);
    if (path === "/patient/reports/tiles") {
      return ok(
        DEPARTMENTS.map((d) => ({
          ...d,
          total_reports: data.reports.filter((r) => r.department_slug === d.slug).length,
        })),
      );
    }
    if (path === "/patient/reports" && method === "GET") {
      const q = (query.get("q") ?? "").toLowerCase();
      const department = query.get("department") ?? "";
      const status = query.get("validation_status") ?? "";
      const limit = Number(query.get("limit") ?? 20);
      const offset = Number(query.get("offset") ?? 0);
      const matching = data.reports
        .filter((r) => !q || [r.title, r.original_file_name, r.summary ?? ""].some((t) => t.toLowerCase().includes(q)))
        .filter((r) => !department || r.department_slug === department)
        .filter((r) => !status || r.validation_status === status);
      return ok({ items: matching.slice(offset, offset + limit), total: matching.length, limit, offset });
    }
    if (path === "/patient/reports/upload" && method === "POST") {
      uploads.push(b);
      const file = b.file as { name: string };
      const dept = DEPARTMENTS.find((d) => d.slug === b.department) ?? DEPARTMENTS[0];
      const created = aReport({
        id: nextId++,
        title: String(b.title ?? file.name.replace(/\.[^.]+$/, "")),
        original_file_name: file.name,
        department_name: dept.name,
        department_slug: dept.slug,
        ocr_status: file.name.includes("unreadable") ? "FAILED" : "COMPLETED",
        extracted_text: file.name.includes("unreadable") ? null : "Hemoglobin 13.2 g/dL",
      });
      data.reports.unshift(created);
      return ok(created, 201);
    }
    const one = /^\/patient\/reports\/(\d+)$/.exec(path);
    if (one) {
      const index = data.reports.findIndex((r) => r.id === Number(one[1]));
      if (index < 0) return { status: 404, body: { detail: "Report not found." } };
      if (method === "GET") return ok(data.reports[index]);
      if (method === "DELETE") {
        data.reports.splice(index, 1);
        return ok({ message: "Report deleted successfully." });
      }
      if (method === "PATCH") {
        const next = { ...data.reports[index] };
        if (b.title !== undefined) next.title = String(b.title);
        if (b.department !== undefined) {
          const dept = DEPARTMENTS.find((d) => d.slug === b.department)!;
          next.department_slug = dept.slug;
          next.department_name = dept.name;
        }
        if (b.extracted_text !== undefined) {
          next.extracted_text = String(b.extracted_text);
          next.ocr_status = "REVIEWED";
        }
        data.reports[index] = next;
        return ok(next);
      }
    }
    const again = /^\/patient\/reports\/(\d+)\/regenerate-ocr$/.exec(path);
    if (again) {
      const index = data.reports.findIndex((r) => r.id === Number(again[1]));
      data.reports[index] = { ...data.reports[index], ocr_status: "COMPLETED", extracted_text: "Hemoglobin 13.2 g/dL" };
      return ok(data.reports[index]);
    }
    const explain = /^\/patient\/reports\/(\d+)\/explanation$/.exec(path);
    if (explain) return ok(data.explanations[Number(explain[1])] ?? anExplanation());
    const ask = /^\/patient\/reports\/(\d+)\/ask$/.exec(path);
    if (ask) {
      asked.push(b as { question: string; topic?: string; history: unknown[] });
      return ok(data.answer);
    }
    return null;
  };

  return { extra, asked, uploads };
}
