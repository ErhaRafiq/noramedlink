"""The demo home visits: 294 requests in every status but "offered" (an offer lives two minutes, so a seeded one
would be passed on by the worker moments after the seed). Pure, seeded generation (no database).

The offers, step times, audit rows and notifications mirror what services/home_visits/workflow.py writes, and the
doctors are chosen with the real ranking (services/home_visits/matching.py), so the history reads like a real one.
The live visits (accepted, en route, arrived, finished) are never given to the demo login doctor and never share a
doctor, because the database allows a doctor one active visit at a time.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field, fields
from datetime import datetime, timedelta

from services.demo_dataset.doctors import DoctorSpec
from services.demo_dataset.patients import PatientSpec
from services.demo_dataset.places import CITY_BY_NAME, UNCOVERED_TOWNS, scatter_point
from services.home_visits import matching
from services.home_visits.matching import Candidate
from services.home_visits.offers import MAX_OFFERS, WINDOW
from services.symptom_checker import EMERGENCY_NOTICE

STATUS_COUNTS = (
    ("closed", 115), ("cancelled", 50), ("no_doctor_found", 30), ("declined", 25), ("expired", 20),
    ("referred_emergency", 20), ("completed", 10), ("arrived", 8), ("en_route", 8), ("accepted", 8),
)  # fmt: skip
LIVE = ("accepted", "en_route", "arrived", "completed")
CANCEL_KINDS = ("offered",) * 20 + ("accepted",) * 12 + ("en_route",) * 10 + ("doctor_after_arrival",) * 8
CANCEL_REASON_LABELS = ("doctor unwell", "urgent case elsewhere", "too far to reach", "patient could not be reached")

REASONS: dict[str, tuple[str, ...]] = {
    "General Physician": (
        "fever and a cold for two days",
        "mild cough and a sore throat",
        "body aches and tiredness",
        "mild fever with a runny nose",
        "feeling run down with a mild fever",
    ),
    "Pediatrician": (
        "my child has a mild fever and a runny nose",
        "my baby has a mild cold and cough",
        "my son has a mild cough and a cold",
    ),
    "Dermatologist": ("itchy skin rash on the arms", "dry patches and itching on the legs"),
    "Endocrinologist": ("sugar check and review of diabetes medicines", "thyroid review and feeling tired"),
    "Gastroenterologist": ("acidity and mild stomach pain", "bloating and constipation"),
    "Psychiatrist": ("anxiety and cannot sleep at night", "low mood and poor appetite"),
}
SPECIALTY_WEIGHTS = (
    ("General Physician", 60), ("Pediatrician", 15), ("Dermatologist", 8), ("Endocrinologist", 6),
    ("Gastroenterologist", 7), ("Psychiatrist", 4),
)  # fmt: skip
FINDINGS = (
    "Mild viral fever, throat slightly red, chest clear.",
    "Mild dehydration, tolerating fluids.",
    "Seasonal allergy symptoms, no fever.",
    "Mild skin infection of one forearm.",
    "Blood pressure and sugar within the patient's usual range.",
    "Tiredness after poor sleep, no warning signs.",
    "Mild acid reflux, no warning signs.",
)
ADVICE = (
    "Rest, plenty of fluids and paracetamol if needed.",
    "Oral rehydration salts and a light diet.",
    "Avoid the trigger and use the cream as shown.",
    "Keep taking the usual medicines and recheck the sugar in a week.",
    "Smaller meals and avoid lying down after eating.",
)
FOLLOW_UP = (
    "Clinic visit if the fever lasts more than 3 days.",
    "None needed.",
    "Review in one week.",
    "Call if symptoms get worse.",
    "Bring the next lab report to the clinic.",
)


@dataclass
class OfferSpec:
    doctor_index: int
    position: int
    score: float
    distance_km: float
    outcome: str  # accepted, declined, expired or withdrawn
    offered_at: datetime
    expires_at: datetime
    responded_at: datetime | None


@dataclass
class EventSpec:
    """One thing that happened: an audit row (when `audit_action` is set) and at most one notification."""

    at: datetime
    audit_action: str | None
    actor: str  # patient, doctor or system
    actor_index: int | None  # a patient or doctor index
    detail: str = ""
    notify: tuple[str, int, str, str, str] | None = None  # (patient|doctor, index, kind, title, body)
    notify_key: str = ""  # the dedupe key suffix, such as "accepted" or "offered:12"


@dataclass
class HomeVisitSpec:
    patient_index: int
    mode: str
    preferred_gender: str | None
    reason: str
    specialty: str
    phone: str
    address_text: str
    latitude: float
    longitude: float
    accuracy_m: float | None
    location_source: str
    created_at: datetime
    status: str = "offered"
    doctor_index: int | None = None
    eta_minutes: int | None = None
    findings: str | None = None
    advice: str | None = None
    follow_up: str | None = None
    ended_reason: str | None = None
    accepted_at: datetime | None = None
    en_route_at: datetime | None = None
    arrived_at: datetime | None = None
    completed_at: datetime | None = None
    closed_at: datetime | None = None
    ended_at: datetime | None = None
    offers: list[OfferSpec] = field(default_factory=list)
    events: list[EventSpec] = field(default_factory=list)

    def shift(self, delta: timedelta) -> None:
        """Move every moment of this visit by `delta` (used to put a live visit just before "now")."""
        for f in fields(self):
            if isinstance(getattr(self, f.name), datetime):
                setattr(self, f.name, getattr(self, f.name) + delta)
        for offer in self.offers:
            offer.offered_at += delta
            offer.expires_at += delta
            offer.responded_at = offer.responded_at + delta if offer.responded_at else None
        for event in self.events:
            event.at += delta

    def last_moment(self) -> datetime:
        moments = [getattr(self, f.name) for f in fields(self) if isinstance(getattr(self, f.name), datetime)]
        moments += [o.responded_at or o.offered_at for o in self.offers] + [e.at for e in self.events]
        return max(moments)


def _secs(rng: random.Random, low: int, high: int) -> timedelta:
    return timedelta(seconds=rng.randint(low, high))


def _mins(rng: random.Random, low: int, high: int) -> timedelta:
    return timedelta(minutes=rng.randint(low, high), seconds=rng.randint(0, 59))


class _Builder:
    def __init__(self, rng: random.Random, doctors: list[DoctorSpec], patients: list[PatientSpec], as_of: datetime):
        self.rng, self.doctors, self.patients, self.as_of = rng, doctors, patients, as_of
        self.by_index = {d.index: d for d in doctors}
        self.live_doctors: set[int] = set()
        self.live_patients: set[int] = set()

    # ---- drawing a request ---------------------------------------------------------------------------------------
    def draw(self, *, live: bool = False, uncovered: bool = False, min_ranked: int = 1):
        rng = self.rng
        for _ in range(500):
            pool = [p for p in self.patients[1:] if p.index not in self.live_patients] if live else self.patients
            patient = rng.choice(pool)  # patient 1 is the demo login: never on a live visit
            specialty = rng.choices([s for s, _ in SPECIALTY_WEIGHTS], weights=[w for _, w in SPECIALTY_WEIGHTS])[0]
            if patient.age < 12:
                specialty = "Pediatrician" if rng.random() < 0.85 else "General Physician"
            elif specialty == "Pediatrician":
                specialty = "General Physician"
            if uncovered:
                town, lat, lon = rng.choice(UNCOVERED_TOWNS)
                address = f"House {patient.index % 60 + 1}, {town} (demo address, outside every service area)"
                return patient, specialty, lat, lon, address, None, []
            city = CITY_BY_NAME[patient.city]
            area = next(a for a in city.areas if a.name == patient.area)
            lat, lon = scatter_point(rng, area.lat, area.lon, 0.8)
            gender = rng.choice(("female", "male")) if rng.random() < 0.12 else None
            exclude = (self.live_doctors | {1}) if live else set()
            candidates = [
                Candidate(
                    d.index, d.specialty, d.latitude, d.longitude, d.radius_km, matching.AVAILABLE_NOW, False, d.gender
                )
                for d in self.doctors
                if d.enabled and d.index not in exclude
            ]
            ranked = matching.rank(candidates, lat, lon, specialty, gender=gender)
            if len(ranked) >= min_ranked:
                return patient, specialty, lat, lon, patient.address, gender, ranked
        raise RuntimeError("could not draw a home visit")  # pragma: no cover

    def new(self, drawn, mode: str, created_at: datetime) -> HomeVisitSpec:
        patient, specialty, lat, lon, address, gender, _ranked = drawn
        rng = self.rng
        device = rng.random() < 0.85
        hv = HomeVisitSpec(
            patient_index=patient.index,
            mode=mode,
            preferred_gender=gender,
            reason=rng.choice(REASONS[specialty]),
            specialty=specialty,
            phone=patient.phone,
            address_text=address,
            latitude=lat,
            longitude=lon,
            accuracy_m=round(rng.uniform(15, 800), 1) if device else None,
            location_source="device" if device else "manual",
            created_at=created_at,
        )
        hv.events.append(EventSpec(created_at, "home_visit.request", "patient", patient.index, f"mode {mode}"))
        return hv

    def past(self) -> datetime:
        return self.as_of - timedelta(days=self.rng.randint(1, 120), seconds=self.rng.randint(0, 86_000))

    # ---- offers and steps --------------------------------------------------------------------------------------------
    def offer(self, hv: HomeVisitSpec, entry, start: datetime, outcome: str) -> OfferSpec:
        rng = self.rng
        expires = start + WINDOW[hv.mode]
        responded = {
            "accepted": start + _secs(rng, 10, 90), "declined": start + _secs(rng, 15, 100),
            "expired": expires, "withdrawn": None,
        }[outcome]  # fmt: skip
        spec = OfferSpec(
            entry.doctor_id,
            len(hv.offers) + 1,
            entry.score,
            round(entry.distance_km, 3),
            outcome,
            start,
            expires,
            responded,
        )
        hv.offers.append(spec)
        doctor = entry.doctor_id
        hv.events.append(EventSpec(
            start, "home_visit.offer", "system", None, f"offer {spec.position} of {MAX_OFFERS}",
            ("doctor", doctor, "home_visit_offered", "A home visit request is waiting",
             "A patient near you asked for a home visit. Open it and accept or decline before the time runs out."),
            f"offered:{doctor}",
        ))  # fmt: skip
        if outcome == "declined":
            hv.events.append(EventSpec(responded, "home_visit.decline", "doctor", doctor))
        elif outcome == "expired":
            hv.events.append(EventSpec(
                responded, None, "system", None, "",
                ("doctor", doctor, "home_visit_withdrawn", "A home visit request is no longer waiting",
                 "The time to answer a home visit request ran out."), f"withdrawn:{doctor}",
            ))  # fmt: skip
        return spec

    def failed_offers(self, hv: HomeVisitSpec, ranked, count: int, start: datetime) -> datetime:
        """`count` offers in a row that nobody took (declined or timed out); returns when the next one starts."""
        at = start
        for entry in ranked[:count]:
            at = self.offer(hv, entry, at, self.rng.choice(("declined", "expired"))).responded_at
        return at

    def accept(self, hv: HomeVisitSpec, entry, start: datetime) -> None:
        offer = self.offer(hv, entry, start, "accepted")
        hv.doctor_index, hv.accepted_at = entry.doctor_id, offer.responded_at
        name = self.by_index[entry.doctor_id].full_name
        hv.events.append(EventSpec(
            offer.responded_at, "home_visit.accept", "doctor", entry.doctor_id,
            notify=("patient", hv.patient_index, "home_visit_accepted", "A doctor accepted your home visit",
                    f"{name} accepted your request. You will be told when they set out."), notify_key="accepted",
        ))  # fmt: skip

    def steps(self, hv: HomeVisitSpec, until: str) -> None:
        """Walk an accepted visit forward: en route, arrived, completed, closed."""
        rng = self.rng
        name = self.by_index[hv.doctor_index].full_name
        d, p = hv.doctor_index, hv.patient_index
        hv.en_route_at = hv.accepted_at + _mins(rng, 2, 10)
        hv.eta_minutes = rng.randint(10, 45) if rng.random() < 0.7 else None
        estimate = (
            f" Their own estimate is about {hv.eta_minutes} minutes; it is not a tracked time."
            if hv.eta_minutes
            else ""
        )
        hv.events.append(EventSpec(
            hv.en_route_at, "home_visit.en_route", "doctor", d, "estimate typed by the doctor" if hv.eta_minutes else "",
            ("patient", p, "home_visit_en_route", "Your doctor is on the way", f"{name} has set out.{estimate}"), "en_route",
        ))  # fmt: skip
        if until == "en_route":
            return
        hv.arrived_at = hv.en_route_at + _mins(rng, 8, 40)
        hv.events.append(EventSpec(
            hv.arrived_at, "home_visit.arrive", "doctor", d,
            notify=("patient", p, "home_visit_arrived", "Your doctor has arrived", f"{name} marked the visit as started."),
            notify_key="arrived",
        ))  # fmt: skip
        if until == "arrived":
            return
        hv.completed_at = hv.arrived_at + _mins(rng, 20, 60)
        hv.events.append(EventSpec(
            hv.completed_at, "home_visit.complete", "doctor", d,
            notify=("patient", p, "home_visit_completed", "Your home visit is finished",
                    f"{name} finished the visit. A summary will be saved to your record."), notify_key="completed",
        ))  # fmt: skip
        if until == "completed":
            return
        hv.closed_at = hv.completed_at + _mins(rng, 2, 15)
        hv.findings, hv.advice, hv.follow_up = rng.choice(FINDINGS), rng.choice(ADVICE), rng.choice(FOLLOW_UP)
        hv.events.append(EventSpec(
            hv.closed_at, "home_visit.close", "doctor", d,
            notify=("patient", p, "home_visit_closed", "Your visit summary is saved",
                    f"The summary from {name} is saved in your home visits."), notify_key="closed",
        ))  # fmt: skip

    def end(self, hv: HomeVisitSpec, status: str, at: datetime, reason: str) -> None:
        hv.status, hv.ended_at, hv.ended_reason = status, at, reason

    # ---- one request per status ------------------------------------------------------------------------------------------
    def closed(self) -> HomeVisitSpec:
        rng = self.rng
        drawn = self.draw(min_ranked=5)
        ranked = drawn[6]
        mode = "auto" if rng.random() < 0.8 else "choose"
        hv = self.new(drawn, mode, self.past())
        prior = rng.choices((0, 1, 2, 3), weights=(60, 25, 10, 5))[0] if mode == "auto" else 0
        start = self.failed_offers(hv, ranked, prior, hv.created_at)
        entry = ranked[prior] if mode == "auto" else ranked[rng.randrange(min(5, len(ranked)))]
        self.accept(hv, entry, start)
        self.steps(hv, "closed")
        hv.status = "closed"
        return hv

    def cancelled(self, kind: str) -> HomeVisitSpec:
        rng = self.rng
        drawn = self.draw(min_ranked=5)
        ranked = drawn[6]
        hv = self.new(drawn, "auto", self.past())
        cancel_patient = EventSpec
        if kind == "offered":
            start = self.failed_offers(hv, ranked, rng.choice((0, 0, 1)), hv.created_at)
            offer = self.offer(hv, ranked[len(hv.offers)], start, "withdrawn")
            at = start + _secs(rng, 20, 90)
            hv.events.append(
                cancel_patient(
                    at,
                    "home_visit.cancel",
                    "patient",
                    hv.patient_index,
                    "",
                    (
                        "doctor",
                        offer.doctor_index,
                        "home_visit_withdrawn",
                        "A home visit request is no longer waiting",
                        "The patient cancelled the request.",
                    ),
                    f"withdrawn:{offer.doctor_index}",
                )
            )
            self.end(hv, "cancelled", at, "Cancelled by the patient.")
            return hv
        self.accept(hv, ranked[0], hv.created_at)
        if kind == "doctor_after_arrival":
            self.steps(hv, "arrived")
            at = hv.arrived_at + _mins(rng, 5, 20)
            label = rng.choice(CANCEL_REASON_LABELS)
            name = self.by_index[hv.doctor_index].full_name
            hv.events.append(
                cancel_patient(
                    at,
                    "home_visit.cancel",
                    "doctor",
                    hv.doctor_index,
                    f"after arrival: {label}",
                    (
                        "patient",
                        hv.patient_index,
                        "home_visit_cancelled",
                        "Your home visit was cancelled",
                        f"{name} cancelled the visit. You can send a new request.",
                    ),
                    "cancelled",
                )
            )
            self.end(hv, "cancelled", at, "Cancelled by the doctor.")
            return hv
        if kind == "en_route":
            self.steps(hv, "en_route")
        at = (hv.en_route_at or hv.accepted_at) + _mins(rng, 1, 10)
        hv.events.append(
            cancel_patient(
                at,
                "home_visit.cancel",
                "patient",
                hv.patient_index,
                "",
                (
                    "doctor",
                    hv.doctor_index,
                    "home_visit_cancelled",
                    "A home visit was cancelled",
                    "The patient cancelled the home visit.",
                ),
                "cancelled",
            )
        )
        self.end(hv, "cancelled", at, "Cancelled by the patient.")
        return hv

    def declined(self) -> HomeVisitSpec:
        rng = self.rng
        drawn = self.draw(min_ranked=1)
        ranked = drawn[6]
        hv = self.new(drawn, "choose", self.past())
        offer = self.offer(hv, ranked[rng.randrange(min(5, len(ranked)))], hv.created_at, "declined")
        hv.events.append(EventSpec(
            offer.responded_at, None, "system", None, "",
            ("patient", hv.patient_index, "home_visit_declined", "The doctor could not take your request",
             "The doctor you chose declined. You can send a new request."), "declined",
        ))  # fmt: skip
        self.end(hv, "declined", offer.responded_at, "The doctor declined.")
        return hv

    def expired(self) -> HomeVisitSpec:
        rng = self.rng
        drawn = self.draw(min_ranked=1)
        ranked = drawn[6]
        hv = self.new(drawn, "choose", self.past())
        offer = self.offer(hv, ranked[rng.randrange(min(5, len(ranked)))], hv.created_at, "expired")
        hv.events.append(EventSpec(
            offer.responded_at, "home_visit.expire", "system", None, "chosen doctor did not answer",
            ("patient", hv.patient_index, "home_visit_expired", "Your home visit request was not answered",
             "The doctor you chose did not answer in time. You can send a new request."), "expired",
        ))  # fmt: skip
        self.end(hv, "expired", offer.responded_at, "No answer in time.")
        return hv

    def no_doctor(self, with_offers: bool) -> HomeVisitSpec:
        rng = self.rng
        drawn = self.draw(min_ranked=5) if with_offers else self.draw(uncovered=True)
        hv = self.new(drawn, "auto", self.past())
        count = rng.randint(3, 5) if with_offers else 0
        at = self.failed_offers(hv, drawn[6], count, hv.created_at) if with_offers else hv.created_at + _secs(rng, 1, 3)
        hv.events.append(EventSpec(
            at, "home_visit.no_doctor", "system", None, f"{count} offered" if with_offers else "0 eligible",
            ("patient", hv.patient_index, "home_visit_no_doctor", "No doctor was found for a home visit",
             "No doctor near you could take this request. You can try again later or book a clinic appointment."), "no_doctor",
        ))  # fmt: skip
        self.end(hv, "no_doctor_found", at, "No doctor could take the request.")
        return hv

    def referred(self, before_accept: bool) -> HomeVisitSpec:
        rng = self.rng
        drawn = self.draw(min_ranked=5)
        ranked = drawn[6]
        hv = self.new(drawn, "auto", self.past())
        emergency = (
            "patient",
            hv.patient_index,
            "home_visit_emergency",
            "Please get emergency care now",
            EMERGENCY_NOTICE,
        )
        if before_accept:
            offer = self.offer(hv, ranked[0], hv.created_at, "withdrawn")
            at = hv.created_at + _secs(rng, 20, 80)
            hv.events.append(
                EventSpec(at, "home_visit.escalate", "doctor", offer.doctor_index, "", emergency, "emergency")
            )
        else:
            self.accept(hv, ranked[0], hv.created_at)
            stage = rng.choice(("accepted", "en_route", "arrived"))
            if stage != "accepted":
                self.steps(hv, stage)
            at = (hv.arrived_at or hv.en_route_at or hv.accepted_at) + _mins(rng, 1, 12)
            hv.events.append(
                EventSpec(at, "home_visit.escalate", "doctor", hv.doctor_index, "", emergency, "emergency")
            )
        self.end(hv, "referred_emergency", at, "Referred to emergency care.")
        return hv

    def live(self, status: str) -> HomeVisitSpec:
        drawn = self.draw(live=True, min_ranked=2)
        ranked = drawn[6]
        hv = self.new(drawn, "auto", self.as_of - timedelta(days=1))
        self.accept(hv, ranked[0], hv.created_at)
        if status != "accepted":
            self.steps(hv, status)
        hv.status = status
        # Put the last step a few minutes before "now"
        hv.shift((self.as_of - self.rng.choice((3, 6, 9, 12)) * timedelta(minutes=1)) - hv.last_moment())
        self.live_doctors.add(hv.doctor_index)
        self.live_patients.add(hv.patient_index)
        return hv


def build_home_visits(
    rng: random.Random, doctors: list[DoctorSpec], patients: list[PatientSpec], as_of: datetime
) -> list[HomeVisitSpec]:
    b = _Builder(rng, doctors, patients, as_of)
    out: list[HomeVisitSpec] = []
    for status, count in STATUS_COUNTS:
        for k in range(count):
            if status == "closed":
                out.append(b.closed())
            elif status == "cancelled":
                out.append(b.cancelled(CANCEL_KINDS[k]))
            elif status == "no_doctor_found":
                out.append(b.no_doctor(with_offers=k >= 10))
            elif status == "declined":
                out.append(b.declined())
            elif status == "expired":
                out.append(b.expired())
            elif status == "referred_emergency":
                out.append(b.referred(before_accept=k < 8))
            else:
                out.append(b.live(status))
    out.sort(key=lambda hv: hv.created_at)
    return out
