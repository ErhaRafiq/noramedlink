"""The 600 demo home-visit doctors: pure, seeded generation (no database).

Each doctor is a made-up person ("[DEMO] Dr. ..."), placed in a real neighbourhood of one of ten cities, with a
specialty from the home-visit suitability table, a fee, languages, a weekly schedule and a simulated PMDC
verification (a number in the reserved 7-digit range, never a real registration number).
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import time

from services.demo_dataset import names
from services.demo_dataset.places import CITIES, SCATTER_KM, SPECIALTIES, SPECIALTY_COUNTS, City, scatter_point

PMDC_FIRST_NUMBER = 9_900_001  # the reserved range starts at 9,900,000 (services/pmdc.py)
HOME_FEE_RANGES = {
    "General Physician": (1500, 3500),
    "Pediatrician": (2000, 4000),
    "Dermatologist": (2500, 5000),
    "Endocrinologist": (3500, 6000),
    "Gastroenterologist": (3000, 5500),
    "Psychiatrist": (3000, 6000),
}
QUALIFICATIONS = {
    "General Physician": ("MBBS", "MBBS", "MBBS, MRCGP", "MBBS, FCPS (Family Medicine)"),
    "Pediatrician": ("MBBS, FCPS (Paediatrics)", "MBBS, DCH", "MBBS, MRCPCH"),
    "Dermatologist": ("MBBS, FCPS (Dermatology)", "MBBS, DDV"),
    "Endocrinologist": ("MBBS, FCPS (Endocrinology)", "MBBS, FCPS (Medicine), Diploma in Diabetes"),
    "Gastroenterologist": ("MBBS, FCPS (Gastroenterology)", "MBBS, FCPS (Medicine), Fellowship in Hepatology"),
    "Psychiatrist": ("MBBS, FCPS (Psychiatry)", "MBBS, MCPS (Psychiatry)"),
}
# Weekly schedule patterns and their share of each city's doctors. "off": home visits switched off.
PATTERN_SHARES = (("24h", 0.18), ("day", 0.35), ("evening", 0.22), ("split", 0.15))
PMDC_NOTE = "Demo seed: simulated administrator verification, not checked on the PMDC register."
PMDC_SOURCE = "demo seed"

PUNJABI = {
    "Islamabad": 0.55,
    "Rawalpindi": 0.60,
    "Lahore": 0.85,
    "Faisalabad": 0.90,
    "Multan": 0.70,
    "Sialkot": 0.95,
    "Karachi": 0.15,
}
PASHTO = {"Peshawar": 0.90, "Quetta": 0.40, "Islamabad": 0.12, "Rawalpindi": 0.15, "Karachi": 0.08}
SINDHI = {"Karachi": 0.25, "Hyderabad": 0.90}

Window = tuple[int, time, time]


@dataclass
class DoctorSpec:
    index: int
    city: str
    area: str
    gender: str
    first: str
    last: str
    specialty: str
    latitude: float
    longitude: float
    radius_km: int
    languages: list[str]
    years: int
    home_fee: int
    consultation_fee: int
    qualifications: str
    modes: str
    pattern: str  # 24h, day, evening, split or off
    windows: list[Window] = field(default_factory=list)
    login: bool = False  # the one doctor whose password is kept in the git-ignored login file

    @property
    def enabled(self) -> bool:
        return self.pattern != "off"

    @property
    def full_name(self) -> str:
        return f"{names.NAME_PREFIX}Dr. {self.first} {self.last}"

    @property
    def email(self) -> str:
        return names.doctor_email(self.index)

    @property
    def phone(self) -> str:
        return names.doctor_phone(self.index)

    @property
    def pmdc_number(self) -> str:
        suffix = next(c.province_suffix for c in CITIES if c.name == self.city)
        return f"{PMDC_FIRST_NUMBER + self.index - 1}-{suffix}"

    @property
    def hospital(self) -> str:
        return f"DEMO clinic, {self.area} {self.city} (test data)"[:180]


def _split_quota(count: int) -> dict[str, int]:
    quotas = {name: round(share * count) for name, share in PATTERN_SHARES}
    quotas["off"] = max(0, count - sum(quotas.values()))
    return quotas


def weekly_windows(pattern: str, rng: random.Random) -> list[Window]:
    """The doctor's weekly hours in clinic time, as (weekday 0=Monday, start, end)."""
    if pattern == "24h":
        return [(d, time(0, 0), time(23, 59)) for d in range(7)]
    if pattern in ("day", "off"):
        start, end, days = rng.choice(((9, 17, 6), (8, 16, 5), (10, 18, 6), (9, 17, 7)))
        return [(d, time(start, 0), time(end, 0)) for d in range(days)]
    if pattern == "evening":
        start, end, days = rng.choice(((16, 22, 7), (17, 23, 6), (16, 22, 6)))
        return [(d, time(start, 0), time(end, 0)) for d in range(days)]
    rows: list[Window] = []  # split: morning and evening, Monday to Saturday
    for day in range(6):
        rows += [(day, time(9, 0), time(13, 0)), (day, time(17, 0), time(21, 0))]
    return rows


def _languages(rng: random.Random, city: str) -> list[str]:
    langs = ["Urdu"]
    if rng.random() < 0.92:
        langs.append("English")
    for language, table, other in (("Punjabi", PUNJABI, 0.03), ("Pashto", PASHTO, 0.01), ("Sindhi", SINDHI, 0.01)):
        if rng.random() < table.get(city, other):
            langs.append(language)
    return langs


def _fees(rng: random.Random, specialty: str, city: City) -> tuple[int, int]:
    low, high = HOME_FEE_RANGES[specialty]
    home = round(rng.uniform(low, high) * city.fee_tier / 100.0) * 100
    consult = max(200, round(home * rng.uniform(0.6, 0.8) / 100.0) * 100)
    return home, consult


def _years(rng: random.Random, specialty: str) -> int:
    years = min(35, max(1, int(rng.gammavariate(2.0, 5.0))))
    return max(6, years) if specialty != "General Physician" else years


def build_doctors(rng: random.Random) -> list[DoctorSpec]:
    """All demo doctors, numbered 1 upward city by city. Doctor 1 (Islamabad, F-6, General Physician, on duty
    around the clock, home visits on) is the demo login doctor."""
    total = sum(c.doctors for c in CITIES)
    genders = ["male" if rng.random() < 0.55 else "female" for _ in range(total)]
    people = names.unique_names(rng, total, genders)
    doctors: list[DoctorSpec] = []
    for city in CITIES:
        counts = SPECIALTY_COUNTS[city.name]
        assert sum(counts) == city.doctors, city.name
        specialties = [s for s, n in zip(SPECIALTIES, counts, strict=False) for _ in range(n)]
        rng.shuffle(specialties)
        if city.name == "Islamabad":
            specialties.insert(0, specialties.pop(specialties.index("General Physician")))  # doctor 1 is a GP
        patterns = [p for p, n in _split_quota(city.doctors).items() for _ in range(n)]
        rng.shuffle(patterns)
        if city.name == "Islamabad":
            patterns.insert(0, patterns.pop(patterns.index("24h")))  # and works around the clock
        for k in range(city.doctors):
            index = len(doctors) + 1
            area = city.areas[k % len(city.areas)]
            specialty = specialties[k]
            lat, lon = scatter_point(rng, area.lat, area.lon, SCATTER_KM)
            home_fee, consult_fee = _fees(rng, specialty, city)
            pattern = patterns[k]
            doctors.append(
                DoctorSpec(
                    index=index,
                    city=city.name,
                    area=area.name,
                    gender=genders[index - 1],
                    first=people[index - 1][0],
                    last=people[index - 1][1],
                    specialty=specialty,
                    latitude=lat,
                    longitude=lon,
                    radius_km=rng.choice(city.radii_km),
                    languages=_languages(rng, city.name),
                    years=_years(rng, specialty),
                    home_fee=home_fee,
                    consultation_fee=consult_fee,
                    qualifications=rng.choice(QUALIFICATIONS[specialty]),
                    modes="in_clinic,home,online" if rng.random() < 0.35 else "in_clinic,home",
                    pattern=pattern,
                    windows=weekly_windows(pattern, rng),
                    login=index == 1,
                )
            )
    return doctors
