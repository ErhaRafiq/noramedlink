"""Demo doctors for trying the home-visit service on a development database (scripts/home_visit_demo.py).

They are clearly labelled test accounts: every name starts with "[DEMO]", every email is
demo-homevisit-<key>@example.test, and the PMDC number starts with DEMO-. They carry the PMDC-verified badge so
the directory and the home-visit list look as they will with real doctors, but PMDC_NOTE says they were never
checked on the register. The coordinates are approximate places across Islamabad, picked by hand; they are not
real clinics, and the fees are made up. Nothing here is used by the app itself.
"""

from __future__ import annotations

from dataclasses import dataclass

NAME_PREFIX = "[DEMO] "
EMAIL_PREFIX = "demo-homevisit-"
EMAIL_SUFFIX = "@example.test"
HOSPITAL = "DEMO clinic (test account, not a real clinic)"


@dataclass(frozen=True)
class DemoDoctor:
    key: str
    name: str
    specialty: str
    area: str
    latitude: float
    longitude: float
    radius_km: float
    fee: int  # PKR, a made-up demo fee

    @property
    def email(self) -> str:
        return f"{EMAIL_PREFIX}{self.key}{EMAIL_SUFFIX}"

    @property
    def full_name(self) -> str:
        return f"{NAME_PREFIX}{self.name} ({self.area})"

    @property
    def pmdc(self) -> str:
        return f"DEMO-{self.key.upper()}"


DOCTORS = (
    DemoDoctor("f6", "Dr. Demo Fatima", "General Physician", "F-6", 33.7295, 73.0757, 8, 2500),
    DemoDoctor("f7", "Dr. Demo Faisal", "Pediatrician", "F-7", 33.7215, 73.0560, 8, 2800),
    DemoDoctor("f8", "Dr. Demo Fiza", "Dermatologist", "F-8", 33.7090, 73.0380, 8, 3000),
    DemoDoctor("f10", "Dr. Demo Farah", "General Physician", "F-10", 33.6938, 73.0129, 10, 2000),
    DemoDoctor("f11", "Dr. Demo Fahad", "Endocrinologist", "F-11", 33.6840, 72.9880, 8, 3500),
    DemoDoctor("g6", "Dr. Demo Gulnaz", "General Physician", "G-6", 33.7110, 73.0850, 8, 2200),
    DemoDoctor("g9", "Dr. Demo Gohar", "Gastroenterologist", "G-9", 33.6990, 73.0360, 8, 3200),
    DemoDoctor("g10", "Dr. Demo Ghazi", "General Physician", "G-10", 33.6840, 73.0200, 8, 1900),
    DemoDoctor("g11", "Dr. Demo Ghazal", "General Physician", "G-11", 33.6710, 72.9930, 10, 1800),
    DemoDoctor("g13", "Dr. Demo Ghulam", "Pediatrician", "G-13", 33.6490, 72.9770, 10, 2300),
    DemoDoctor("i8", "Dr. Demo Iqra", "General Physician", "I-8", 33.6660, 73.0750, 8, 2100),
    DemoDoctor("i10", "Dr. Demo Imran", "Psychiatrist", "I-10", 33.6475, 73.0370, 10, 3400),
    DemoDoctor("e11", "Dr. Demo Eman", "General Physician", "E-11", 33.7000, 72.9830, 8, 2000),
    DemoDoctor("bluearea", "Dr. Demo Bilal", "Dermatologist", "Blue Area", 33.7100, 73.0551, 10, 2500),
    DemoDoctor("dha", "Dr. Demo Danish", "General Physician", "DHA Phase 2", 33.5380, 73.1330, 20, 2600),
    DemoDoctor("bahria", "Dr. Demo Basit", "Pediatrician", "Bahria Town", 33.5240, 73.1190, 25, 2200),
)

# Shown on the doctor's profile and to an administrator: these are test accounts, whatever the badge says.
PMDC_NOTE = "DEMO account: not checked on the PMDC register."


def is_demo_account(email: str, full_name: str) -> bool:
    """Only an account matching both the email pattern and the name prefix is ever removed by the script."""
    return email.startswith(EMAIL_PREFIX) and email.endswith(EMAIL_SUFFIX) and full_name.startswith(NAME_PREFIX)
