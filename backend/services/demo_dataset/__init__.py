"""The synthetic demo dataset (scripts/demo_dataset.py): about 600 home-visit doctors, 500 patients, 2,000
appointments, 1,000 lab reports and 294 home visits, all made up and all marked as demo data.

Everything here is pure, seeded generation with no database: the same seed and "as of" moment always give the same
dataset. The script writes it to a database; the tests check it. Nothing here is used by the app itself.
"""

from __future__ import annotations

import random
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from services.demo_dataset.appointments import AppointmentSpec, build_appointments
from services.demo_dataset.doctors import DoctorSpec, build_doctors
from services.demo_dataset.homevisits import HomeVisitSpec, build_home_visits
from services.demo_dataset.patients import PatientSpec, build_patients
from services.demo_dataset.reports import ReportSpec, build_reports

SEED = 20261128


@dataclass
class Dataset:
    as_of: datetime
    doctors: list[DoctorSpec]
    patients: list[PatientSpec]
    appointments: list[AppointmentSpec]
    home_visits: list[HomeVisitSpec]
    reports: list[ReportSpec]


def build_dataset(as_of: datetime, lab_fn: Callable[..., Any], labs: Sequence[tuple], seed: int = SEED) -> Dataset:
    """Each part has its own random stream, so changing one part never changes another."""
    doctors = build_doctors(random.Random(f"{seed}-doctors"))
    patients = build_patients(random.Random(f"{seed}-patients"), as_of.date())
    return Dataset(
        as_of,
        doctors,
        patients,
        build_appointments(random.Random(f"{seed}-appointments"), doctors, patients, as_of),
        build_home_visits(random.Random(f"{seed}-home-visits"), doctors, patients, as_of),
        build_reports(random.Random(f"{seed}-reports"), patients, as_of, lab_fn, labs),
    )
