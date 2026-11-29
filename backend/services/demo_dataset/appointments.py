"""2,000 demo appointments with their payments and ratings: pure, seeded generation (no database).

Past and future, booked, completed, cancelled and missed, always inside the doctor's weekly hours, never two
bookings for one doctor or one patient at the same time (the database refuses a double booking). A payment exists
for about 82% of them, in a realistic mix: paid, pending, refunded, refund pending and refund failed.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta

from services import clock
from services.demo_dataset.doctors import DoctorSpec
from services.demo_dataset.patients import PatientSpec

STATUS_COUNTS = (("BOOKED", 700), ("COMPLETED", 800), ("CANCELLED", 300), ("NO_SHOW", 200))
REASONS = (
    "Fever and cough for three days",
    "Follow-up visit",
    "Skin rash",
    "Stomach pain and acidity",
    "Routine check-up",
    "Headache and tiredness",
    "Sugar and blood pressure review",
    "Child with a cold",
    "Trouble sleeping",
    "Back pain",
    "Sore throat",
    "Review of lab report",
)
COMMENTS = (
    "Listened carefully and explained everything.",
    "Clear advice, thank you.",
    "Waited a little, but a good visit.",
    "Very kind and professional.",
    "Helpful follow-up plan.",
    "Explained the medicines well.",
)
RATING_WEIGHTS = ((5, 52), (4, 30), (3, 11), (2, 4), (1, 3))
PAYMENT_SHARE = 0.82


@dataclass
class PaymentSpec:
    status: str
    amount: int
    paid_at: datetime | None
    refunded_at: datetime | None


@dataclass
class ReviewSpec:
    rating: int
    comment: str | None
    created_at: datetime


@dataclass
class AppointmentSpec:
    patient_index: int
    doctor_index: int
    start: datetime  # UTC
    status: str
    mode: str
    reason: str
    created_at: datetime
    payment: PaymentSpec | None = None
    review: ReviewSpec | None = None

    @property
    def payment_status(self) -> str:
        return self.payment.status if self.payment else "PENDING"


def _slot(rng: random.Random, doctor: DoctorSpec, day: date) -> datetime | None:
    """A start time on `day` inside one of the doctor's weekly windows (clinic time), as UTC; None: none that day."""
    windows = [w for w in doctor.windows if w[0] == day.weekday()]
    if not windows:
        return None
    _weekday, start, end = rng.choice(windows)
    first = max(start, time(8, 0)) if (end.hour - start.hour) >= 20 else start  # a 24h doctor is booked in the day
    last_minutes = min(end.hour * 60 + end.minute, 21 * 60 if (end.hour - start.hour) >= 20 else 24 * 60) - 30
    slots = list(range(first.hour * 60 + first.minute, last_minutes + 1, 30))
    if not slots:
        return None
    minute = rng.choice(slots)
    local = datetime.combine(day, time(minute // 60, minute % 60), tzinfo=clock.zone())
    return local.astimezone(UTC)


def _pay(
    rng: random.Random, status: str, doctor: DoctorSpec, start: datetime, created: datetime, as_of: datetime
) -> PaymentSpec | None:
    if rng.random() >= PAYMENT_SHARE:
        return None
    amount = doctor.consultation_fee
    if status == "BOOKED":
        paid = rng.random() < 0.8
        return PaymentSpec(
            "PAID" if paid else "PENDING", amount, created + timedelta(minutes=5) if paid else None, None
        )
    if status in ("COMPLETED", "NO_SHOW"):
        return PaymentSpec("PAID", amount, created + timedelta(minutes=5), None)
    pick = rng.random()  # cancelled
    if pick < 0.08:
        return PaymentSpec("PENDING", amount, None, None)
    paid_at = created + timedelta(minutes=5)
    if pick < 0.08 + 0.80 * 0.92:
        return PaymentSpec("REFUNDED", amount, paid_at, min(as_of, paid_at + timedelta(hours=rng.randint(2, 48))))
    return PaymentSpec("REFUND_PENDING" if rng.random() < 0.67 else "REFUND_FAILED", amount, paid_at, None)


def build_appointments(
    rng: random.Random, doctors: list[DoctorSpec], patients: list[PatientSpec], as_of: datetime
) -> list[AppointmentSpec]:
    by_city: dict[str, list[DoctorSpec]] = {}
    for d in doctors:
        by_city.setdefault(d.city, []).append(d)
    popularity = {d.index: rng.gammavariate(1.5, 1.0) + 0.1 for d in doctors}
    statuses = [s for s, n in STATUS_COUNTS for _ in range(n)]
    rng.shuffle(statuses)
    taken_doctor: set[tuple[int, datetime]] = set()
    taken_patient: set[tuple[int, datetime]] = set()
    today = as_of.astimezone(clock.zone()).date()
    out: list[AppointmentSpec] = []
    for status in statuses:
        for _attempt in range(200):
            patient = rng.choice(patients)
            pool = by_city[patient.city]
            doctor = rng.choices(pool, weights=[popularity[d.index] for d in pool])[0]
            future = status == "BOOKED" or (status == "CANCELLED" and rng.random() < 0.4)
            offset = rng.randint(1, 30) if future else -rng.randint(2, 180 if status != "CANCELLED" else 120)
            start = _slot(rng, doctor, today + timedelta(days=offset))
            if start is None:
                continue
            live = status != "CANCELLED"
            if live and ((doctor.index, start) in taken_doctor or (patient.index, start) in taken_patient):
                continue
            if live:
                taken_doctor.add((doctor.index, start))
                taken_patient.add((patient.index, start))
            if future:
                created = as_of - timedelta(hours=rng.randint(1, 240))
            else:
                created = min(as_of, start - timedelta(days=rng.randint(0, 14), hours=rng.randint(1, 12)))
            mode = rng.choices(("in_clinic", "online", "home"), weights=(65, 20, 15))[0]
            if mode == "online" and "online" not in doctor.modes:
                mode = "in_clinic"
            spec = AppointmentSpec(patient.index, doctor.index, start, status, mode, rng.choice(REASONS), created)
            spec.payment = _pay(rng, status, doctor, start, created, as_of)
            if status == "COMPLETED" and rng.random() < 0.70:
                rating = rng.choices([r for r, _ in RATING_WEIGHTS], weights=[w for _, w in RATING_WEIGHTS])[0]
                spec.review = ReviewSpec(
                    rating,
                    rng.choice(COMMENTS) if rng.random() < 0.4 else None,
                    min(as_of, start + timedelta(hours=rng.randint(1, 72))),
                )
            out.append(spec)
            break
        else:  # pragma: no cover - 200 tries always find a free slot with this many doctors
            raise RuntimeError("no free appointment slot found")
    return out
