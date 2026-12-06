"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { ExternalLink, MapPin, Phone, Star } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonCard } from "@/components/ui/skeleton";
import { useClinicDirectory } from "@/hooks/home-visits/use-clinic-directory";
import { useLocationPicker } from "@/hooks/home-visits/use-location-picker";
import { signOut } from "@/lib/auth";
import { cn } from "@/lib/cn";
import type { ClinicListing, HomeVisitPlace } from "@/lib/types";
import { LocationPicker } from "./LocationPicker";

/** Opens Google Maps in a new tab at the listing's coordinates. A fixed address, nothing from the listing's text. */
export function mapsLink(listing: Pick<ClinicListing, "latitude" | "longitude">) {
  return `https://www.google.com/maps/search/?api=1&query=${listing.latitude},${listing.longitude}`;
}

/** A phone number as a tel: link: digits and a leading plus only. */
export function telLink(phone: string) {
  return `tel:${phone.replace(/[^0-9+]/g, "")}`;
}

const dateLabel = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";

/** What the disabled button says. These listings have no account here, so nothing can be sent to them. */
export const NOT_CONNECTED_LABEL = "Not available: not connected with Nora MedLink yet";

/**
 * Real clinics and doctors from public Google Maps listings, nearest first, with a specialty filter. They are
 * unverified and not on Nora: no PMDC badge, and no way to send a request (the button is disabled and calls nothing).
 * `variant="section"` is the middle section of the doctor choice; `"standalone"` (the default) is the list shown after
 * "no doctor found". Pass the patient's place, or leave it out and the list asks for it.
 */
export function ClinicDirectory({
  place,
  intro,
  variant = "standalone",
}: {
  place?: HomeVisitPlace | null;
  intro?: string;
  variant?: "section" | "standalone";
}) {
  const picker = useLocationPicker();
  const where = place ?? picker.place;
  const list = useClinicDirectory(where);
  const titleId = useId();
  const inChoice = variant === "section";

  return (
    <section aria-labelledby={titleId} className="mt-6 rounded-card border border-amber-200 bg-amber-50/40 p-5 sm:p-6">
      <h3 id={titleId} className="text-base font-semibold text-ink">
        {inChoice ? (
          "Not available yet (not connected with Nora MedLink)"
        ) : (
          <>
            Real clinics &amp; doctors near you{" "}
            <span className="block text-sm font-medium text-ink-muted sm:inline">(unverified, not on Nora, call them directly)</span>
          </>
        )}
      </h3>
      {inChoice ? (
        <p className="mt-1 text-sm text-ink-muted">
          Real clinics and doctors from Google Maps (unverified, not on Nora). They have not joined Nora MedLink, so a request
          cannot be sent to them. Call them directly.
        </p>
      ) : null}
      {intro ? <p className="mt-2 text-sm text-ink-muted">{intro}</p> : null}
      <p className="mt-2 text-xs leading-5 text-ink-muted">
        {list.meta?.notice ??
          "These are public Google Maps listings. Nora has not checked them, they have not agreed to take requests here, and nothing on this list is sent to them."}
      </p>
      <JoinAsDoctor />

      {!where ? (
        <div className="mt-4">
          <LocationPicker picker={picker} legend="Where are you?" missing="A location is needed to sort the clinics by distance." />
        </div>
      ) : list.status === "loading" || list.status === "idle" ? (
        <SkeletonCard lines={4} className="mt-4 border-0 p-0 shadow-none" />
      ) : list.status === "error" ? (
        <Alert tone="error" className="mt-4">
          <p>{list.error}</p>
          <Button variant="secondary" size="sm" className="mt-2" onClick={list.retry}>
            Try again
          </Button>
        </Alert>
      ) : (
        <>
          {list.meta && list.meta.specialties.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by specialty">
              <FilterChip active={list.specialty === undefined} onClick={() => list.chooseSpecialty(undefined)}>
                All
              </FilterChip>
              {list.meta.specialties.map((s) => (
                <FilterChip key={s.key} active={list.specialty === s.key} onClick={() => list.chooseSpecialty(s.key)}>
                  {s.label} ({s.count})
                </FilterChip>
              ))}
            </div>
          ) : null}

          {list.items.length === 0 ? (
            <EmptyState className="mt-4" icon={MapPin} title="No clinics listed here" description="There are no listings for this choice yet." />
          ) : (
            <ul className="mt-4 space-y-3">
              {list.items.map((clinic) => (
                <li key={clinic.id} className="rounded-control border border-line bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 break-words text-sm font-semibold text-ink">{clinic.name}</p>
                    <Badge tone="warning">Unverified · not on Nora</Badge>
                  </div>
                  <p className="mt-0.5 break-words text-xs text-ink-muted">{clinic.specialty_label}</p>
                  {clinic.address ? <p className="mt-1 break-words text-xs leading-5 text-ink-muted">{clinic.address}</p> : null}
                  <p className="mt-1 text-xs text-ink-muted">{clinic.distance}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
                    <Star className="h-3.5 w-3.5 text-amber-500" aria-hidden />
                    {clinic.google_rating !== null
                      ? `Google rating ${clinic.google_rating.toFixed(1)} (${clinic.google_review_count.toLocaleString("en-PK")} ${clinic.google_review_count === 1 ? "review" : "reviews"})`
                      : "No Google rating"}
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled
                    aria-disabled="true"
                    className="mt-3 h-auto w-full !whitespace-normal bg-slate-100 text-left text-slate-500 sm:w-auto"
                  >
                    {NOT_CONNECTED_LABEL}
                  </Button>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    {clinic.phone ? (
                      <a href={telLink(clinic.phone)} className="secondary-button inline-flex min-h-[36px] items-center gap-2 px-3 text-xs">
                        <Phone className="h-3.5 w-3.5" aria-hidden />
                        Call {clinic.phone}
                      </a>
                    ) : (
                      <span className="text-xs font-medium text-ink-muted">No phone listed</span>
                    )}
                    <a
                      href={mapsLink(clinic)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-brand-blue hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      Open in Google Maps
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {list.meta && list.items.length < list.meta.total ? (
            <Button variant="secondary" size="sm" className="mt-4" loading={list.more} onClick={() => void list.showMore()}>
              {list.more ? "Loading..." : `Show more (${list.meta.total - list.items.length} left)`}
            </Button>
          ) : null}
          {list.meta ? (
            <p className="mt-4 text-xs leading-5 text-ink-muted">
              Source: {list.meta.source}, collected {dateLabel(list.meta.collected_on)}. Ratings are Google&apos;s, not Nora&apos;s. Distances are
              straight lines, not road distances. Listings can be out of date: phone first.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * "Are you a doctor?" The sign-up page is only for visitors who are signed out (a signed-in person is sent to their dashboard),
 * so joining means signing out of this patient account first. The patient is asked before that happens, because a request
 * being filled in on this page would be lost.
 */
function JoinAsDoctor() {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
    await signOut();
    router.push("/signup?role=doctor");
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
      <span>Are you a doctor?</span>
      <button type="button" onClick={() => setAsking(true)} className="font-semibold text-brand-blue hover:underline">
        Sign out and join as a doctor
      </button>
      <ConfirmDialog
        open={asking}
        title="Sign out to join as a doctor?"
        description="Doctor accounts are created from the sign-up page, which needs you to be signed out of this patient account. Anything you have typed in the request form will be lost."
        confirmLabel="Sign out and continue"
        pendingLabel="Signing out..."
        pending={leaving}
        tone="primary"
        onConfirm={() => void leave()}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "min-h-[32px] rounded-full border px-3 py-1 text-xs font-medium transition",
        active ? "border-brand-blue bg-brand-blue text-white" : "border-line bg-white text-slate-600 hover:bg-surface-soft",
      )}
    >
      {children}
    </button>
  );
}
