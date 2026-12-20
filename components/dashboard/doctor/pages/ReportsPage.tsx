"use client";

import Link from "next/link";
import { useState } from "react";

import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { validationLabel } from "@/lib/patient-dashboard";
import { formatDateTime } from "../sections";
import { useDoctor } from "../DoctorContext";
import { PageTitle } from "./PageTitle";
import { ShowMore, usePaged } from "./ListControls";

const RANK: Record<string, number> = { HIGH_RISK: 0, CAUTION: 1 };
const TONE: Record<string, string> = {
  HIGH_RISK: "bg-rose-50 text-rose-700 border-rose-100",
  CAUTION: "bg-amber-50 text-amber-700 border-amber-100",
};

/** Reports that patients with access have uploaded, the ones needing attention first. */
export function ReportsPage() {
  const { dashboard } = useDoctor();
  const { overview, isLoading } = dashboard;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "attention">("all");

  const names = new Map((overview?.patients ?? []).map((p) => [p.id, p.name]));
  const reports = [...(overview?.medicalRecords ?? [])]
    .filter((r) => (filter === "all" || r.validationStatus === "HIGH_RISK" || r.validationStatus === "CAUTION") && `${r.title} ${names.get(r.userId) ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (RANK[a.validationStatus ?? ""] ?? 2) - (RANK[b.validationStatus ?? ""] ?? 2) || +new Date(b.createdAt) - +new Date(a.createdAt));
  const paged = usePaged(reports, 10);

  return (
    <>
      <PageTitle eyebrow="Review" title="Reports to review" text="Reports from patients who gave you access. Reports needing attention come first." />
      {isLoading || !overview ? (
        <div role="status" aria-label="Loading reports">
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <Card>
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                paged.reset();
              }}
              aria-label="Search reports"
              placeholder="Search by report or patient"
              className="form-field text-sm"
            />
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value as "all" | "attention");
                paged.reset();
              }}
              aria-label="Filter reports"
              className="form-field text-sm"
            >
              <option value="all">All reports</option>
              <option value="attention">Needing attention</option>
            </select>
          </div>
          {overview.medicalRecords.length === 0 ? (
            <EmptyState title="No shared reports" description="Reports appear here after a patient gives you access and has uploaded some." />
          ) : reports.length === 0 ? (
            <EmptyState title="No report matches" description="Try a different search or filter." />
          ) : (
            <ul className="space-y-3">
              {paged.visible.map((r) => (
                <li key={r.id}>
                  <Link href={`/dashboard/doctor/patients/${r.userId}/reports`} className="block rounded-control border border-line bg-white p-4 transition-colors hover:border-line-strong">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="break-words text-sm font-semibold text-ink">{r.title}</p>
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE[r.validationStatus ?? ""] ?? "bg-slate-100 text-slate-600 border-slate-200"}`}>{validationLabel(r.validationStatus)}</span>
                    </div>
                    <p className="mt-1 break-words text-xs font-medium text-slate-500">
                      {names.get(r.userId) ?? "Patient"} · {r.department} · {formatDateTime(r.createdAt)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <ShowMore hasMore={paged.hasMore} remaining={paged.remaining} onClick={paged.showMore} />
          <p className="mt-4 text-xs text-slate-400">Summaries are AI-generated and advisory only. Verify against the original report.</p>
        </Card>
      )}
    </>
  );
}
