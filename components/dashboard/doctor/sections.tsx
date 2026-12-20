"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Activity, FileSearch, KeyRound, Pill } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState as SharedEmptyState } from "@/components/ui/empty-state";
import { validationLabel } from "@/lib/patient-dashboard";
import { ShowMore, usePaged } from "./pages/ListControls";
import type { DoctorOverview } from "@/lib/types";

type Patient = DoctorOverview["patients"][number];
type Report = DoctorOverview["medicalRecords"][number];
type Medicine = DoctorOverview["medications"][number];

export function formatDateTime(value: string | null | undefined) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatStatus(value: string) {
  return value.replaceAll("_", " ").toLowerCase();
}

function validationTone(status: string | null) {
  if (status === "HIGH_RISK") return "bg-rose-50 text-rose-700 border-rose-100";
  if (status === "CAUTION") return "bg-amber-50 text-amber-700 border-amber-100";
  return "bg-slate-100 text-slate-600 border-slate-200";
}

function AccessBadge({ hasAccess }: { hasAccess: boolean }) {
  return <Badge tone={hasAccess ? "success" : "warning"}>{hasAccess ? "Access active" : "Needs code"}</Badge>;
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <SharedEmptyState title={title} description={text} />;
}

function SectionHeading({ eyebrow, title, aside }: { eyebrow: string; title: string; aside?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4">
      <div>
        <p className="section-eyebrow">{eyebrow}</p>
        <h2 className="mt-1.5 text-lg font-semibold text-ink">{title}</h2>
      </div>
      {aside}
    </div>
  );
}

function selectableClass(selected: boolean) {
  return `w-full rounded-control border p-4 text-left transition-colors ${
    selected ? "border-brand-blue bg-blue-50/60" : "border-line bg-white hover:border-line-strong"
  }`;
}

export function UnlockCard({ isUnlocking, onUnlock }: { isUnlocking: boolean; onUnlock: (code: string) => Promise<boolean> }) {
  const [code, setCode] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await onUnlock(code)) {
      setCode("");
    }
  }

  return (
    <Card id="unlock">
      <SectionHeading eyebrow="Patient consent" title="Unlock a patient file" />
      <form className="space-y-3" onSubmit={handleSubmit}>
        <p className="text-sm leading-6 text-slate-500">
          Ask the patient to generate a one-time code on their dashboard (Doctor Access) and enter it here. Access lasts for
          this consultation; end it when you are done.
        </p>
        <label htmlFor="patient-access-code" className="block text-sm font-medium text-slate-700">
          One-time code
        </label>
        <input
          id="patient-access-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          placeholder="6-digit code"
          className="form-field"
        />
        <Button type="submit" loading={isUnlocking} icon={<KeyRound className="h-4 w-4" />} className="w-full">
          {isUnlocking ? "Unlocking..." : "Unlock file"}
        </Button>
      </form>
    </Card>
  );
}

export function ActivePatientsCard({ patients }: { patients: Patient[] }) {
  const [query, setQuery] = useState("");
  const shown = patients.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const paged = usePaged(shown, 10);
  return (
    <Card id="patients-list">
      <SectionHeading eyebrow="Active consultations" title="Patients with access" aside={<span className="soft-badge">{patients.length} active</span>} />
      {patients.length > 0 ? (
        <>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              paged.reset();
            }}
            aria-label="Search patients by name"
            placeholder="Search by name"
            className="form-field mb-4 text-sm"
          />
          {shown.length === 0 ? (
            <EmptyState title="No patient matches" text="Try a different name." />
          ) : (
            <ul className="space-y-3">
              {paged.visible.map((patient) => (
                <li key={patient.id}>
                  <Link href={`/dashboard/doctor/patients/${patient.id}`} className={`block ${selectableClass(false)}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="break-words text-sm font-semibold text-ink">{patient.name}</p>
                      <span className="text-xs font-medium text-slate-500">
                        {patient.recordCount} report{patient.recordCount === 1 ? "" : "s"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-500">Access until {formatDateTime(patient.accessExpiresAt)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <ShowMore hasMore={paged.hasMore} remaining={paged.remaining} onClick={paged.showMore} />
        </>
      ) : (
        <EmptyState title="No active consultations" text="Patients appear here after you unlock their file with a one-time code." />
      )}
    </Card>
  );
}

/** The top of a patient's page: the name, the access window and the button that ends the consultation. */
export function PatientHeader({ patient, isEnding, onEndAccess }: { patient: Patient; isEnding: boolean; onEndAccess: (patientId: number) => void }) {
  return (
    <Card id="patient-file">
      <SectionHeading
        eyebrow="Patient file"
        title={patient.name}
        aside={
          <Button variant="danger" size="sm" loading={isEnding} onClick={() => onEndAccess(patient.id)}>
            {isEnding ? "Ending..." : "End consultation"}
          </Button>
        }
      />
      <p className="break-words text-xs font-medium text-slate-500">
        {patient.email ? `${patient.email} · ` : ""}Access until {formatDateTime(patient.accessExpiresAt)}
      </p>
    </Card>
  );
}

export function LatestVitals({ patient }: { patient: Patient }) {
  return (
    <Card>
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        <Activity className="h-4 w-4" aria-hidden /> Latest vitals
      </p>
      {patient.latestVitals ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <VitalTile label="Blood pressure" value={patient.latestVitals.bloodPressure} />
          <VitalTile label="Sugar level" value={patient.latestVitals.sugarLevel} />
          <VitalTile label="Recorded" value={formatDateTime(patient.latestVitals.createdAt)} small />
        </div>
      ) : (
        <p className="text-sm text-slate-500">The patient has not recorded any vitals.</p>
      )}
    </Card>
  );
}

export function PatientReportsList({ reports }: { reports: Report[] }) {
  const paged = usePaged(reports, 5);
  return (
    <Card id="patient-reports">
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        <FileSearch className="h-4 w-4" aria-hidden /> Reports ({reports.length})
      </p>
      {reports.length > 0 ? (
        <div className="space-y-3">
          {paged.visible.map((report) => (
            <article key={report.id} className="rounded-control border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="break-words text-sm font-semibold text-ink">{report.title}</p>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${validationTone(report.validationStatus)}`}>{validationLabel(report.validationStatus)}</span>
              </div>
              <p className="mt-1 text-xs font-medium text-slate-500">
                {report.department} · {formatDateTime(report.createdAt)} · OCR {formatStatus(report.scanStatus)}
              </p>
              {report.summary || report.extractedText ? (
                <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-600">{report.summary || report.extractedText}</p>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No text was extracted from this report.</p>
              )}
            </article>
          ))}
          <ShowMore hasMore={paged.hasMore} remaining={paged.remaining} onClick={paged.showMore} />
          <p className="text-xs leading-5 text-slate-400">Summaries are AI-generated and advisory only. Verify against the original report.</p>
        </div>
      ) : (
        <p className="text-sm text-slate-500">The patient has not uploaded any reports.</p>
      )}
    </Card>
  );
}

export function PatientMedicinesList({ medicines }: { medicines: Medicine[] }) {
  return (
    <Card id="patient-medicines">
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        <Pill className="h-4 w-4" aria-hidden /> Medicines ({medicines.length})
      </p>
      {medicines.length > 0 ? (
        <div className="space-y-2">
          {medicines.map((medicine) => (
            <div key={medicine.id} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface-soft px-4 py-3">
              <p className="break-words text-sm font-semibold text-ink">
                {medicine.name}
                {medicine.dosage ? <span className="font-semibold text-slate-500"> · {medicine.dosage}</span> : null}
              </p>
              <span className="text-xs font-medium capitalize text-slate-500">{formatStatus(medicine.status)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-500">The patient has not added any medicines.</p>
      )}
    </Card>
  );
}

function VitalTile({ label, value, small = false }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="rounded-control border border-line bg-surface-soft p-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={small ? "mt-1 text-sm font-semibold text-ink" : "mt-1 text-lg font-semibold text-ink"}>{value}</p>
    </div>
  );
}

export function EmergencyCard({ bookings }: { bookings: DoctorOverview["emergencyBookings"] }) {
  return (
    <Card id="emergency">
      <SectionHeading eyebrow="Read only" title="Home requests from before the home-visit service" />
      {bookings.length > 0 ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {bookings.map((booking) => (
            <article key={booking.id} className="rounded-control border border-line bg-surface-soft p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">{booking.patientName}</p>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-medium capitalize text-slate-600">{formatStatus(booking.status)}</span>
                  <AccessBadge hasAccess={booking.hasDashboardAccess} />
                </div>
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-600">{booking.symptoms}</p>
              <p className="mt-1 text-xs font-medium text-slate-500">
                {booking.phone} · {booking.address} · Requested {formatDateTime(booking.createdAt)}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState title="No earlier requests" text="Requests recorded before the home-visit service that were assigned to you appear here, read only." />
      )}
    </Card>
  );
}
