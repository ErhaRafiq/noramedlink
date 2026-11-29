"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, Printer } from "lucide-react";

import { PageContainer } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PrintLetterhead } from "@/components/ui/PrintLetterhead";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import type { BodySummary, HealthEntry, MedicationSchedule, PatientVitals, Profile } from "@/lib/types";
import { useAuthGuard } from "@/hooks/use-auth-guard";

type RecordData = {
  profile: Profile;
  entries: HealthEntry[];
  body: BodySummary | null;
  vitals: PatientVitals[];
  medicines: MedicationSchedule[];
};

const KIND_LABEL: Record<HealthEntry["kind"], string> = {
  allergy: "Allergies",
  chronic_condition: "Long-term conditions",
  diagnosis: "Diagnoses",
  family_history: "Family history",
};

function day(iso: string | null | undefined) {
  if (!iso) return "not recorded";
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(+date) ? "not recorded" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid border-t border-line pt-5 print:pt-2">
      <h2 className="text-base font-medium text-ink">{title}</h2>
      <div className="mt-3 text-sm text-ink print:mt-1.5 print:text-[10pt]">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-1.5 last:border-0 print:py-0.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * The patient's own record on one printable page (the browser's Print, or Save as PDF). It shows only what the app
 * already holds for the signed-in patient, and says that it is advisory and not a diagnosis.
 */
export function PatientRecordPrint() {
  const auth = useAuthGuard("patient");
  const [data, setData] = useState<RecordData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (auth.status !== "ready") return;
    let live = true;
    Promise.all([api.profile(), api.healthRecord(), api.bodySummary().catch(() => null), api.basicVitalsHistory(), api.medicines()]).then(
      ([profile, entries, body, vitals, medicines]) => live && setData({ profile, entries, body, vitals, medicines }),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [auth.status]);

  if (auth.status === "error") return <Alert tone="error">{auth.message}</Alert>;

  const patient = data?.profile.patient ?? null;
  const entries = data?.entries ?? [];
  const activeMedicines = (data?.medicines ?? []).filter((m) => m.status.toUpperCase() === "ACTIVE" || !m.end_date);

  return (
    <PageContainer narrow>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/dashboard/patient" className="inline-flex items-center gap-2 text-sm text-ink-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to my dashboard
        </Link>
        <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.print()} disabled={!data}>
          Print or save as PDF
        </Button>
      </div>

      {failed ? (
        <Alert tone="error" title="Your record could not be loaded">
          Try again in a moment.
        </Alert>
      ) : !data ? (
        <div role="status" aria-label="Loading your record" className="space-y-4">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : (
        <article className="space-y-6 print:space-y-3 rounded-card border border-line bg-white p-6 shadow-card sm:p-8 print:border-0 print:p-0 print:shadow-none">
          <PrintLetterhead title="Health record summary" date={`Printed on ${day(new Date().toISOString())}`} />
          <header>
            <p className="text-sm text-ink-muted">Patient</p>
            <h1 className="mt-0.5 text-2xl font-medium text-ink">{data.profile.account.full_name}</h1>
          </header>

          <Section title="Personal details">
            <dl>
              <Row label="Age" value={patient ? `${patient.age} years` : "not recorded"} />
              <Row label="Sex" value={patient?.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : "not recorded"} />
              <Row label="Blood group" value={patient?.blood_group || "not recorded"} />
              <Row label="City" value={patient?.city || "not recorded"} />
              <Row
                label="Emergency contact"
                value={patient?.emergency_contact_name ? `${patient.emergency_contact_name}, ${patient.emergency_contact_phone ?? ""}` : "not recorded"}
              />
            </dl>
          </Section>

          <Section title="Weight, height and BMI">
            <dl>
              <Row label="Weight" value={data.body?.weight ? `${data.body.weight.value} kg (${day(data.body.weight.measured_on)})` : "not recorded"} />
              <Row label="Height" value={data.body?.height ? `${data.body.height.value} cm (${day(data.body.height.measured_on)})` : "not recorded"} />
              <Row label="BMI" value={data.body?.bmi ? `${data.body.bmi} kg/m²` : (data.body?.bmi_note ?? "needs a weight and a height")} />
            </dl>
            <p className="mt-2 text-xs text-ink-muted">
              BMI is weight divided by height squared. It is a number, not a verdict: your doctor reads it with your age and history.
            </p>
          </Section>

          {(["allergy", "chronic_condition", "diagnosis", "family_history"] as const).map((kind) => {
            const rows = entries.filter((e) => e.kind === kind && e.status === "active");
            return (
              <Section key={kind} title={KIND_LABEL[kind]}>
                {rows.length === 0 ? (
                  <p className="text-ink-muted">None recorded</p>
                ) : (
                  <ul className="space-y-1">
                    {rows.map((e) => (
                      <li key={e.id}>
                        {e.name}
                        {e.severity ? `, ${e.severity}` : ""}
                        {e.since ? `, since ${day(e.since)}` : ""}
                        {e.note ? <span className="text-ink-muted">. {e.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            );
          })}

          <Section title="Current medicines">
            {activeMedicines.length === 0 ? (
              <p className="text-ink-muted">None recorded</p>
            ) : (
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th scope="col" className="py-1.5 print:py-0.5 pr-4 font-normal">Medicine</th>
                    <th scope="col" className="py-1.5 print:py-0.5 pr-4 font-normal">Dose</th>
                    <th scope="col" className="py-1.5 print:py-0.5 font-normal">Instructions</th>
                  </tr>
                </thead>
                <tbody>
                  {activeMedicines.map((m) => (
                    <tr key={m.id} className="border-b border-line last:border-0">
                      <td className="py-1.5 print:py-0.5 pr-4">{m.medicine_name}</td>
                      <td className="py-1.5 print:py-0.5 pr-4">{m.dosage}</td>
                      <td className="py-1.5 print:py-0.5">{m.instructions || "not recorded"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section title="Recent blood pressure and sugar readings">
            {data.vitals.length === 0 ? (
              <p className="text-ink-muted">None recorded</p>
            ) : (
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th scope="col" className="py-1.5 print:py-0.5 pr-4 font-normal">Date</th>
                    <th scope="col" className="py-1.5 print:py-0.5 pr-4 font-normal">Blood pressure</th>
                    <th scope="col" className="py-1.5 print:py-0.5 font-normal">Sugar level</th>
                  </tr>
                </thead>
                <tbody>
                  {data.vitals.slice(0, 10).map((v) => (
                    <tr key={v.id} className="border-b border-line last:border-0">
                      <td className="py-1.5 print:py-0.5 pr-4 tabular-nums">{day(v.created_at)}</td>
                      <td className="py-1.5 print:py-0.5 pr-4 tabular-nums">{v.blood_pressure}</td>
                      <td className="py-1.5 print:py-0.5 tabular-nums">{v.sugar_level}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <p className="border-t border-line pt-4 text-xs leading-5 text-ink-muted">
            This summary is made from what you and your doctors entered in Nora MedLink. It is advisory, not a diagnosis and
            not a medical document. Check it with a qualified clinician. In an emergency, call 1122.
          </p>
        </article>
      )}
    </PageContainer>
  );
}
