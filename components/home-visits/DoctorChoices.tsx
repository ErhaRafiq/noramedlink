import { UserRound } from "lucide-react";

import { PmdcBadge } from "@/components/doctors/PmdcBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { HomeVisitChoice, HomeVisitPlace } from "@/lib/types";
import { ClinicDirectory } from "./ClinicDirectory";

/**
 * The doctor choice, one list in three sections, in this order:
 *  a. "Available on Nora MedLink": registered doctors, nearest and best match first, with a working Send request button.
 *  b. "Not available yet (not connected with Nora MedLink)": real Google Maps listings. They have no account here, so
 *     their button is disabled and calls nothing; they are never sent a request.
 *  c. "Demo doctors (test accounts)": made-up doctors used for the demonstration, at the bottom.
 * Distances are straight lines. The server leaves the demo doctors out when SHOW_DEMO_DOCTORS is off.
 */
export function DoctorChoices({
  choices,
  place,
  sending,
  disabled,
  onChoose,
  onBack,
}: {
  choices: HomeVisitChoice[];
  place: HomeVisitPlace | null;
  sending: boolean;
  disabled: boolean;
  onChoose: (doctorId: number) => void;
  onBack: () => void;
}) {
  const registered = choices.filter((doctor) => !doctor.is_demo);
  const demo = choices.filter((doctor) => doctor.is_demo);

  return (
    <section aria-label="Doctors near you">
      <section aria-labelledby="choices-available">
        <h3 id="choices-available" className="text-base font-semibold text-ink">
          Available on Nora MedLink
        </h3>
        {registered.length === 0 ? (
          <EmptyState
            className="mt-3"
            icon={UserRound}
            title="No doctor near you can take a home visit right now"
            description="Doctors have to be nearby, switched on for home visits and available. You can try automatic matching, try again later, or book a clinic appointment."
          />
        ) : (
          <>
            <p className="mt-1 text-sm text-ink-muted">
              Choose one doctor. Your request goes to that doctor only, and they have 10 minutes to answer. The fee is the one
              the doctor lists; nothing is paid here.
            </p>
            <DoctorList doctors={registered} sending={sending} disabled={disabled} onChoose={onChoose} />
          </>
        )}
      </section>

      <ClinicDirectory variant="section" place={place} />

      {demo.length > 0 ? (
        <section aria-labelledby="choices-demo" className="mt-6">
          <h3 id="choices-demo" className="text-base font-semibold text-ink">
            Demo doctors (test accounts)
          </h3>
          <p className="mt-1 text-sm text-ink-muted">
            Made-up doctors used to demonstrate Nora MedLink. They are not real people, and a request sent to one is a test.
          </p>
          <DoctorList doctors={demo} sending={sending} disabled={disabled} onChoose={onChoose} />
        </section>
      ) : null}

      <Button variant="ghost" size="sm" className="mt-4" onClick={onBack}>
        Back
      </Button>
    </section>
  );
}

function DoctorList({
  doctors,
  sending,
  disabled,
  onChoose,
}: {
  doctors: HomeVisitChoice[];
  sending: boolean;
  disabled: boolean;
  onChoose: (doctorId: number) => void;
}) {
  return (
    <ul className="mt-3 space-y-3">
      {doctors.map((doctor) => (
        <li key={doctor.doctor_id} className="rounded-control border border-line bg-white p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold text-ink">{doctor.name}</p>
              <p className="break-words text-xs text-ink-muted">
                {doctor.specialty}
                {doctor.gender ? ` · ${doctor.gender === "female" ? "Female" : "Male"} doctor` : ""}
                {doctor.hospital ? `, ${doctor.hospital}` : ""}
              </p>
              <PmdcBadge verified={doctor.pmdc_verified} demo={doctor.is_demo} className="mt-1" />
              <p className="mt-1 text-sm font-medium text-ink">
                {doctor.home_visit_fee !== null
                  ? `Home-visit fee: PKR ${doctor.home_visit_fee.toLocaleString("en-PK")}`
                  : doctor.consultation_fee !== null
                    ? `Consultation fee: PKR ${doctor.consultation_fee.toLocaleString("en-PK")}`
                    : "Fee: not set by the doctor"}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                <span>{doctor.distance}</span>
                <Badge tone={doctor.availability === "now" ? "success" : "info"}>
                  {doctor.availability === "now" ? "Available now" : "Starts within 2 hours"}
                </Badge>
              </p>
            </div>
            <Button
              size="sm"
              loading={sending}
              disabled={disabled}
              onClick={() => onChoose(doctor.doctor_id)}
              aria-label={`Send the request to ${doctor.name}`}
            >
              {sending ? "Sending..." : "Send request"}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
