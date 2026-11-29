"""The 500 demo patients and their health records: pure, seeded generation (no database).

Ages run from newborns to the elderly (18% children), sex is about half and half, weights and heights follow the age
and sex, some women of child-bearing age have a pregnancy status, some patients have allergies or long-term
conditions, and there is a history of weights, vitals, medicines and reminders. Every name starts with "[DEMO]".
"""

from __future__ import annotations

import itertools
import random
from dataclasses import dataclass, field
from datetime import date, timedelta

from services.demo_dataset import names
from services.demo_dataset.places import CITIES, City

PATIENTS = 500
BLOOD_GROUPS = ("A+", "A+", "A-", "B+", "B+", "B-", "AB+", "AB-", "O+", "O+", "O+", "O-")

# (age in years, median height cm, median BMI) for children; adults are drawn from a normal distribution.
CHILD_CURVE = (
    (0, 50, 14.5),
    (1, 75, 16.5),
    (2, 87, 16.0),
    (5, 108, 15.5),
    (10, 138, 17.0),
    (14, 162, 19.5),
    (17, 170, 21.0),
)

CHRONIC = (  # (name, kind, medicine, dose) the knowledge-base names the app recognises
    ("Type 2 diabetes mellitus", "chronic_condition", "Metformin", "500 mg twice daily with meals"),
    ("Hypertension", "chronic_condition", "Amlodipine", "5 mg once daily"),
    ("Hypothyroidism", "chronic_condition", "Levothyroxine", "50 mcg once daily before breakfast"),
    ("Dyslipidaemia", "chronic_condition", "Atorvastatin", "20 mg once daily at night"),
    ("Bronchial asthma", "chronic_condition", "Salbutamol inhaler", "2 puffs when needed"),
    ("Osteoarthritis", "diagnosis", "Paracetamol", "500 mg when needed for pain"),
    ("Iron deficiency anaemia", "diagnosis", "Ferrous sulfate", "200 mg once daily"),
    ("GERD", "diagnosis", "Omeprazole", "20 mg once daily before breakfast"),
)
CHILD_CHRONIC = (CHRONIC[4],)
ALLERGIES = (
    ("Penicillin", "severe"),
    ("Sulfonamides", "moderate"),
    ("Aspirin", "moderate"),
    ("Peanuts", "severe"),
    ("Dust", "mild"),
)
ACUTE = (  # (medicine, dose, instructions, days)
    ("Paracetamol", "500 mg", "Every 6 hours when needed for fever or pain", 5),
    ("Cetirizine", "10 mg", "Once daily at night for 5 days", 5),
    ("Amoxicillin", "500 mg", "Three times daily for 7 days", 7),
    ("Oral rehydration salts", "1 sachet", "After each loose stool", 3),
    ("Azithromycin", "500 mg", "Once daily for 3 days", 3),
)
CHILD_ACUTE = (
    ("Paracetamol", "250 mg per 5 ml syrup", "As directed for fever", 4),
    ("Oral rehydration salts", "1 sachet", "After each loose stool", 3),
    ("Cetirizine", "5 mg per 5 ml syrup", "Once daily at night for 5 days", 5),
)
FREQUENCIES = ("Once daily", "Twice daily", "Three times daily", "Every night")


@dataclass
class Measurement:
    days_ago: int
    weight_kg: float | None
    height_cm: float | None


@dataclass
class Entry:
    kind: str
    name: str
    severity: str | None
    since: date


@dataclass
class MedicationSpec:
    name: str
    dosage: str
    instructions: str
    start_days_ago: int
    duration_days: int | None  # None: ongoing
    reminder: bool = False
    frequency: str = "Once daily"


@dataclass
class PatientSpec:
    index: int
    city: str
    area: str
    gender: str
    first: str
    last: str
    dob: date
    age: float
    blood_group: str
    measurements: list[Measurement] = field(default_factory=list)
    entries: list[Entry] = field(default_factory=list)
    pregnancy: tuple[str, int] | None = None  # (status, days ago it was set)
    vitals: list[tuple[int, str, str]] = field(default_factory=list)  # (days ago, "120/80", "95 mg/dL")
    detailed_vitals: list[tuple[int, int, int, int, int, float, float]] = field(default_factory=list)
    medications: list[MedicationSpec] = field(default_factory=list)
    login: bool = False

    @property
    def full_name(self) -> str:
        return f"{names.NAME_PREFIX}{self.first} {self.last}"

    @property
    def email(self) -> str:
        return names.patient_email(self.index)

    @property
    def phone(self) -> str:
        return names.patient_phone(self.index)

    @property
    def cnic(self) -> str:
        return names.patient_cnic(self.index)

    @property
    def is_child(self) -> bool:
        return self.age < 18

    @property
    def address(self) -> str:
        return f"House {self.index % 90 + 1}, Street {self.index % 17 + 1}, {self.area}, {self.city} (demo address)"

    @property
    def emergency_phone(self) -> str:
        return f"0300-0002{self.index:03d}"


def _interp(curve, age: float, column: int) -> float:
    for (a0, *v0), (a1, *v1) in itertools.pairwise(curve):
        if a0 <= age <= a1:
            t = (age - a0) / (a1 - a0)
            return v0[column] + t * (v1[column] - v0[column])
    return curve[-1][column + 1]


def body(rng: random.Random, age: float, gender: str) -> tuple[float, float]:
    """(height cm, weight kg) for this age and sex, with ordinary spread."""
    if age < 17:
        height = _interp(CHILD_CURVE, age, 0) + rng.gauss(0, 3) - (2 if gender == "female" and age >= 12 else 0)
        bmi = _interp(CHILD_CURVE, age, 1) + rng.gauss(0, 1.3)
    else:
        height = rng.gauss(171 if gender == "male" else 158, 7 if gender == "male" else 6)
        bmi = min(42.0, max(16.0, rng.gauss(25.5, 4.5)))
    height = min(210.0, max(45.0, height))
    weight = max(2.5, bmi * (height / 100) ** 2)
    return round(height, 1), round(weight, 1)


def _age(rng: random.Random) -> float:
    band = rng.random()
    if band < 0.18:
        return round(rng.uniform(0.1, 17.9), 2)
    if band < 0.86:
        return round(min(64.9, max(18.0, rng.triangular(18, 64.9, 36))), 2)
    return round(rng.uniform(65, 90), 2)


def _city_for(rng: random.Random) -> City:
    pick, total = rng.random(), 0.0
    for city in CITIES:
        total += city.patient_share
        if pick < total:
            return city
    return CITIES[0]


def _measurements(rng: random.Random, age: float, gender: str) -> list[Measurement]:
    height, weight = body(rng, age, gender)
    count = rng.choices((1, 2, 3, 4, 5), weights=(30, 25, 20, 15, 10))[0]
    days = sorted(rng.sample(range(5, 540), count), reverse=True)
    out = []
    for step, ago in enumerate(days):
        weight = round(max(2.5, weight * (1 + rng.uniform(-0.02, 0.025) + (0.01 if age < 17 else 0))), 1)
        grown = height + (0.5 * step if age < 17 else 0)
        out.append(Measurement(ago, weight, round(grown, 1) if step == 0 or rng.random() < 0.4 else None))
    return out


def _entries(rng: random.Random, age: float, as_of: date) -> list[Entry]:
    if rng.random() >= 0.35:
        return []
    entries: list[Entry] = []
    pool = CHILD_CHRONIC if age < 18 else CHRONIC
    for name, kind, _medicine, _dose in rng.sample(pool, rng.randint(1, min(3, len(pool)))):
        entries.append(Entry(kind, name, None, as_of - timedelta(days=rng.randint(200, 3000))))
    if rng.random() < 0.45:
        allergy, severity = rng.choice(ALLERGIES)
        entries.append(Entry("allergy", allergy, severity, as_of - timedelta(days=rng.randint(300, 4000))))
    return entries


def _medications(rng: random.Random, age: float, entries: list[Entry]) -> list[MedicationSpec]:
    allergic = {e.name for e in entries if e.kind == "allergy"}
    meds: list[MedicationSpec] = []
    chronic = {c[0]: c for c in CHRONIC}
    for entry in entries:
        if entry.name in chronic:
            _name, _kind, medicine, dose = chronic[entry.name]
            meds.append(
                MedicationSpec(
                    medicine,
                    dose.split(" ")[0] + " " + dose.split(" ")[1],
                    dose,
                    rng.randint(60, 700),
                    None,
                    frequency="Twice daily" if "twice" in dose else "Once daily",
                )
            )
    if rng.random() < 0.35:
        for medicine, dose, instructions, days in rng.sample(CHILD_ACUTE if age < 18 else ACUTE, rng.randint(1, 2)):
            if medicine == "Amoxicillin" and "Penicillin" in allergic:
                continue
            meds.append(
                MedicationSpec(
                    medicine, dose, instructions, rng.randint(0, 90), days, frequency=rng.choice(FREQUENCIES)
                )
            )
    return meds


def build_patients(rng: random.Random, as_of: date) -> list[PatientSpec]:
    genders = ["male" if rng.random() < 0.5 else "female" for _ in range(PATIENTS)]
    people = names.unique_names(rng, PATIENTS, genders)
    patients: list[PatientSpec] = []
    for i in range(1, PATIENTS + 1):
        gender = genders[i - 1]
        age = _age(rng) if i > 1 else 34.0  # patient 1 is the demo login patient: an adult in Islamabad
        city = CITIES[0] if i == 1 else _city_for(rng)
        area = city.areas[1] if i == 1 else rng.choice(city.areas)
        entries = _entries(rng, age, as_of)
        spec = PatientSpec(
            index=i,
            city=city.name,
            area=area.name,
            gender=gender,
            first=people[i - 1][0],
            last=people[i - 1][1],
            dob=as_of - timedelta(days=int(age * 365.25)),
            age=age,
            blood_group=rng.choice(BLOOD_GROUPS),
            measurements=_measurements(rng, age, gender),
            entries=entries,
            medications=_medications(rng, age, entries),
            login=i == 1,
        )
        if gender == "female" and 18 <= age <= 45 and rng.random() < 0.30:
            spec.pregnancy = (
                ("pregnant", rng.randint(10, 120)) if rng.random() < 0.35 else ("not_pregnant", rng.randint(10, 380))
            )
        if age >= 18:
            for ago in sorted(rng.sample(range(1, 90), rng.randint(3, 7)), reverse=True):
                systolic = int(rng.gauss(118 + max(0, age - 40) * 0.5, 9))
                spec.vitals.append(
                    (ago, f"{systolic}/{int(systolic * 0.66 + rng.gauss(0, 4))}", f"{int(rng.gauss(98, 14))} mg/dL")
                )
            if rng.random() < 0.32:
                for ago in sorted(rng.sample(range(0, 14), rng.randint(2, 3)), reverse=True):
                    sys_ = int(rng.gauss(120, 9))
                    spec.detailed_vitals.append(
                        (
                            ago,
                            sys_,
                            int(sys_ * 0.66),
                            rng.randint(62, 98),
                            rng.randint(95, 99),
                            round(rng.uniform(36.4, 37.4), 1),
                            round(rng.gauss(98, 14), 0),
                        )
                    )
        patients.append(spec)
    # The first 400 medicines get a reminder (the app's reminder rows), the rest are only listed.
    flat = [m for p in patients for m in p.medications]
    for m in flat[:400]:
        m.reminder = True
    return patients
