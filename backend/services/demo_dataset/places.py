"""Cities and neighbourhoods for the synthetic demo dataset (scripts/demo_dataset.py).

Every centroid is typed in by hand from general knowledge of the city, not surveyed and not taken from a map
service: treat each as accurate to about 1 to 2 km. A doctor's base is a centroid plus up to SCATTER_KM of random
scatter, so two doctors in one neighbourhood are never at the same point. The tests check that every centroid lies
inside its city's expected span, which catches a typo (a swapped digit), not a 1 km error.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass

SCATTER_KM = 0.7


def scatter_point(rng: random.Random, lat: float, lon: float, radius_km: float) -> tuple[float, float]:
    """A point within `radius_km` of (lat, lon), uniform over the disc."""
    distance = radius_km * math.sqrt(rng.random())
    angle = rng.random() * 2 * math.pi
    return (
        round(lat + distance * math.cos(angle) / 111.19, 6),
        round(lon + distance * math.sin(angle) / (111.19 * math.cos(math.radians(lat))), 6),
    )


@dataclass(frozen=True)
class Area:
    name: str
    lat: float
    lon: float


@dataclass(frozen=True)
class City:
    name: str
    province_suffix: (
        str  # the PMDC ending for the province: P Punjab and Islamabad, S Sindh, N Khyber Pakhtunkhwa, B Balochistan
    )
    lat: float  # the city centre
    lon: float
    max_span_km: float  # no neighbourhood centroid may be farther than this from the centre
    doctors: int
    patient_share: float
    fee_tier: float  # multiplies the home-visit fee: dearer in the big metropolitan cities
    radii_km: tuple[int, ...]  # service radii to draw from (5 to 20 km); repeats make a value likelier
    areas: tuple[Area, ...]


def _areas(*rows: tuple[str, float, float]) -> tuple[Area, ...]:
    return tuple(Area(*row) for row in rows)


CITIES: tuple[City, ...] = (
    City(
        "Islamabad",
        "P",
        33.6844,
        73.0479,
        30,
        150,
        0.20,
        1.15,
        (5, 6, 8, 8, 10, 10, 12, 15, 20),
        _areas(
            ("F-6", 33.7294, 73.0757),
            ("F-7", 33.7215, 73.0560),
            ("F-8", 33.7105, 73.0360),
            ("F-10", 33.6938, 73.0129),
            ("F-11", 33.6840, 72.9880),
            ("G-6", 33.7110, 73.0850),
            ("G-7", 33.7075, 73.0680),
            ("G-8", 33.7020, 73.0420),
            ("G-9", 33.6990, 73.0360),
            ("G-10", 33.6840, 73.0200),
            ("G-11", 33.6710, 72.9930),
            ("G-13", 33.6490, 72.9770),
            ("G-14", 33.6390, 72.9620),
            ("I-8", 33.6660, 73.0750),
            ("I-9", 33.6550, 73.0580),
            ("I-10", 33.6475, 73.0370),
            ("I-11", 33.6400, 73.0150),
            ("E-7", 33.7380, 73.0480),
            ("E-11", 33.7000, 72.9830),
            ("D-12", 33.7060, 72.9650),
            ("H-8", 33.6790, 73.0700),
            ("Blue Area", 33.7100, 73.0551),
            ("DHA Phase 2", 33.5380, 73.1330),
            ("Gulberg Greens", 33.6100, 73.1400),
            ("Korang Town", 33.6270, 73.1150),
            ("Bhara Kahu", 33.7230, 73.1750),
            ("Bani Gala", 33.7020, 73.1330),
            ("Park Road", 33.6850, 73.1250),
            ("Tarlai", 33.6500, 73.1270),
            ("Shah Allah Ditta", 33.7400, 73.0230),
            ("Golra Mor", 33.6900, 72.9780),
        ),
    ),
    City(
        "Rawalpindi",
        "P",
        33.5651,
        73.0169,
        20,
        120,
        0.15,
        1.05,
        (5, 6, 8, 8, 10, 10, 12, 15, 20),
        _areas(
            ("Saddar", 33.5970, 73.0480),
            ("Satellite Town", 33.6370, 73.0680),
            ("Chaklala Scheme III", 33.5880, 73.0980),
            ("Westridge", 33.6070, 73.0220),
            ("Bahria Town Phase 4", 33.5240, 73.1190),
            ("Peshawar Road", 33.6150, 73.0000),
            ("Lalazar", 33.6070, 73.0750),
            ("Murree Road", 33.6130, 73.0640),
            ("Adiala Road", 33.5300, 73.0700),
            ("Dhok Hassu", 33.6260, 73.0150),
            ("Gulraiz", 33.5650, 73.0700),
            ("Tench Bhatta", 33.6290, 73.0510),
            ("Committee Chowk", 33.6010, 73.0600),
            ("Raja Bazaar", 33.6040, 73.0540),
            ("Commercial Market", 33.5990, 73.0690),
            ("Chaklala Scheme I", 33.5900, 73.0850),
        ),
    ),
    City(
        "Lahore",
        "P",
        31.5204,
        74.3587,
        30,
        80,
        0.17,
        1.15,
        (8, 10, 12, 15, 20),
        _areas(
            ("DHA Phase 5", 31.4780, 74.4070),
            ("Gulberg III", 31.5170, 74.3470),
            ("Johar Town", 31.4690, 74.2730),
            ("Model Town", 31.4880, 74.3300),
            ("Bahria Town Lahore", 31.3650, 74.1800),
            ("Allama Iqbal Town", 31.5100, 74.2880),
            ("Lahore Cantt", 31.5330, 74.3880),
            ("Samanabad", 31.5450, 74.2950),
            ("Wapda Town", 31.4510, 74.2650),
            ("Faisal Town", 31.4820, 74.3080),
        ),
    ),
    City(
        "Karachi",
        "S",
        24.8607,
        67.0011,
        30,
        80,
        0.18,
        1.15,
        (8, 10, 12, 15, 20),
        _areas(
            ("Clifton", 24.8200, 67.0300),
            ("DHA Phase 6", 24.8000, 67.0700),
            ("DHA Phase 2", 24.8330, 67.0700),
            ("Gulshan-e-Iqbal", 24.9200, 67.0900),
            ("North Nazimabad", 24.9380, 67.0420),
            ("PECHS", 24.8700, 67.0600),
            ("Bahadurabad", 24.8800, 67.0700),
            ("Gulistan-e-Johar", 24.9150, 67.1300),
            ("Nazimabad", 24.9100, 67.0300),
            ("Malir Cantt", 24.9480, 67.1800),
        ),
    ),
    City(
        "Peshawar",
        "N",
        34.0151,
        71.5249,
        20,
        40,
        0.07,
        0.9,
        (8, 10, 12, 15, 20),
        _areas(
            ("University Town", 34.0020, 71.4880),
            ("Hayatabad Phase 3", 33.9940, 71.4350),
            ("Hayatabad Phase 1", 33.9750, 71.4180),
            ("Saddar", 34.0010, 71.5430),
            ("Gulbahar", 34.0230, 71.5700),
            ("Regi Model Town", 33.9450, 71.4650),
            ("Peshawar Cantt", 34.0050, 71.5600),
            ("Warsak Road", 34.0470, 71.4600),
        ),
    ),
    City(
        "Faisalabad",
        "P",
        31.4504,
        73.1350,
        15,
        30,
        0.06,
        0.9,
        (10, 12, 15, 20),
        _areas(
            ("Peoples Colony", 31.4300, 73.0900),
            ("Madina Town", 31.4010, 73.0800),
            ("Gulberg", 31.4290, 73.0950),
            ("D Ground", 31.4130, 73.0840),
            ("Satiana Road", 31.3950, 73.0480),
            ("Jaranwala Road", 31.4400, 73.1130),
        ),
    ),
    City(
        "Multan",
        "P",
        30.1575,
        71.5249,
        20,
        30,
        0.06,
        0.9,
        (10, 12, 15, 20),
        _areas(
            ("Multan Cantt", 30.1960, 71.4450),
            ("Gulgasht Colony", 30.2000, 71.4650),
            ("Shah Rukn-e-Alam Colony", 30.2040, 71.4380),
            ("Bosan Road", 30.2310, 71.4560),
            ("Model Town Multan", 30.1950, 71.4720),
            ("Nishtar Road", 30.1930, 71.4750),
        ),
    ),
    City(
        "Quetta",
        "B",
        30.1798,
        66.9750,
        15,
        25,
        0.04,
        0.85,
        (10, 12, 15, 20),
        _areas(
            ("Satellite Town Quetta", 30.2020, 66.9900),
            ("Jinnah Town", 30.1900, 66.9750),
            ("Quetta Cantt", 30.2000, 66.9800),
            ("Brewery Road", 30.1500, 66.9800),
            ("Samungli Road", 30.1450, 66.9400),
        ),
    ),
    City(
        "Sialkot",
        "P",
        32.4945,
        74.5229,
        15,
        25,
        0.04,
        0.85,
        (10, 12, 15, 20),
        _areas(
            ("Sialkot Cantt", 32.4850, 74.5500),
            ("Model Town Sialkot", 32.5010, 74.5330),
            ("Paris Road", 32.5000, 74.5200),
            ("Defence Road", 32.5150, 74.5000),
            ("Kashmir Road", 32.5160, 74.5300),
        ),
    ),
    City(
        "Hyderabad",
        "S",
        25.3960,
        68.3578,
        15,
        20,
        0.03,
        0.85,
        (10, 12, 15, 20),
        _areas(
            ("Latifabad", 25.4090, 68.3340),
            ("Qasimabad", 25.3830, 68.3140),
            ("Hirabad", 25.3860, 68.3640),
            ("Hyderabad Cantt", 25.3830, 68.3540),
        ),
    ),
)

CITY_BY_NAME = {city.name: city for city in CITIES}

# Real towns with no demo doctor anywhere near: a request from one of them finds no doctor.
UNCOVERED_TOWNS: tuple[tuple[str, float, float], ...] = (
    ("Gilgit", 35.9208, 74.3080),
    ("Skardu", 35.2971, 75.6333),
    ("Gwadar", 25.1264, 62.3225),
    ("Chitral", 35.8518, 71.7864),
    ("Dera Ghazi Khan", 30.0489, 70.6455),
)

# Doctors per city and specialty (the six specialties the home-visit suitability table allows).
SPECIALTIES = (
    "General Physician",
    "Pediatrician",
    "Dermatologist",
    "Endocrinologist",
    "Gastroenterologist",
    "Psychiatrist",
)
SPECIALTY_COUNTS: dict[str, tuple[int, ...]] = {
    "Islamabad": (74, 21, 16, 13, 14, 12),
    "Rawalpindi": (60, 18, 12, 10, 11, 9),
    "Lahore": (40, 12, 8, 7, 7, 6),
    "Karachi": (40, 12, 8, 7, 7, 6),
    "Peshawar": (20, 6, 4, 3, 4, 3),
    "Faisalabad": (15, 5, 3, 2, 3, 2),
    "Multan": (15, 5, 3, 2, 3, 2),
    "Quetta": (13, 4, 2, 2, 2, 2),
    "Sialkot": (13, 4, 2, 2, 2, 2),
    "Hyderabad": (10, 3, 2, 2, 2, 1),
}
