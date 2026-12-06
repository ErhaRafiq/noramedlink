"""The clinic list: real Google Maps listings that are unverified and not on Nora.

What must stay true (the owner's rules): they live in their own table, can never receive a home-visit request, never
carry a PMDC badge, and the matching flow stays with registered doctors. No project database and no network here:
the ordering test uses a throwaway in-memory table.
"""

import csv
import io
from datetime import date
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from models import ClinicListing
from routers import home_visits
from services.clinic_directory import SOURCE, search
from services.clinic_directory.cleaning import clean_phone, clean_rows, listing_key
from services.clinic_directory.schemas import ClinicOut, ClinicPage
from services.clinic_directory.specialties import GROUPS, group_for

BACKEND = Path(__file__).resolve().parent.parent
HEADER = ["title", "category", "address", "phone", "review_rating", "review_count", "latitude", "longitude"]


def rows(*entries: list[str]) -> list[dict[str, str]]:
    return list(
        csv.DictReader(io.StringIO("\n".join([",".join(HEADER), *[",".join(f'"{c}"' for c in e) for e in entries]])))
    )


def entry(
    title="Aayan Health Clinic",
    category="Medical clinic",
    address="G-7 Markaz, Islamabad",
    phone="+92 51 2606816",
    rating="4.6",
    reviews="24",
    lat="33.705375",
    lon="73.068264",
) -> list[str]:
    return [title, category, address, phone, rating, reviews, lat, lon]


# --- cleaning --------------------------------------------------------------------------------------------


def test_a_normal_listing_is_kept_with_its_fields():
    result = clean_rows(rows(entry()))
    assert result.skipped == []
    (item,) = result.kept
    assert (item.title, item.specialty, item.phone) == ("Aayan Health Clinic", "clinic", "+92 51 2606816")
    assert (item.rating, item.review_count) == (4.6, 24)


def test_a_listing_outside_islamabad_is_skipped_and_the_reason_is_given():
    result = clean_rows(rows(entry(title="Lahore Clinic", lat="31.52", lon="74.35")))
    assert result.kept == []
    assert result.skipped == [("Lahore Clinic", "outside Islamabad")]


def test_b17_in_the_west_of_islamabad_is_inside():
    assert len(clean_rows(rows(entry(title="B-17 Clinic", lat="33.6796", lon="72.7899"))).kept) == 1


def test_an_apartment_building_is_not_a_clinic():
    result = clean_rows(rows(entry(title="Doctor Heights H-13", category="Apartment building")))
    assert result.kept == [] and result.reasons() == {"not a clinic (a building)": 1}


def test_online_only_with_no_address_is_skipped_but_an_online_doctor_with_an_address_stays():
    online = entry(
        title="Mind Care:Dr Ijaz Ahmad(Online consultation)",
        category="Psychiatrist",
        address="",
        lat="33.7",
        lon="73.0",
    )
    local = entry(
        title="Dr Ayesha (Gynecologist G-13, Online Consultation)", category="Gynecologist", address="G-13, Islamabad"
    )
    result = clean_rows(rows(online, local))
    assert [c.title for c in result.kept] == ["Dr Ayesha (Gynecologist G-13, Online Consultation)"]
    assert result.reasons() == {"online consultation only (no street address)": 1}


def test_a_blank_category_is_kept_only_when_the_name_looks_like_a_clinic():
    result = clean_rows(
        rows(entry(title="Ali Clinic", category=""), entry(title="Blue Star Traders", category="", lat="33.71"))
    )
    assert [c.title for c in result.kept] == ["Ali Clinic"]
    assert result.reasons() == {"no category and the name does not look like a clinic": 1}


def test_the_same_listing_twice_is_one_row_and_its_key_is_stable():
    result = clean_rows(rows(entry(), entry()))
    assert len(result.kept) == 1 and result.reasons() == {"duplicate listing": 1}
    assert listing_key("Aayan Health Clinic", 33.705375, 73.068264) == listing_key(
        "AAYAN HEALTH CLINIC", 33.705375, 73.068264
    )


def test_a_missing_phone_stays_missing_and_a_bad_one_is_dropped():
    assert clean_rows(rows(entry(phone=""))).kept[0].phone is None
    assert clean_phone("call me maybe") is None
    assert clean_phone("12") is None
    assert clean_phone("+92 51 111 786 005") == "+92 51 111 786 005"


def test_google_rating_is_only_kept_when_it_has_reviews_behind_it():
    assert clean_rows(rows(entry(rating="0", reviews="0"))).kept[0].rating is None
    assert clean_rows(rows(entry(rating="4.80", reviews="244"))).kept[0].rating == 4.8


# --- the filter groups -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("category", "group"),
    [
        ("Doctor", "general"),
        ("Hospital", "hospital"),
        ("Psychiatric hospital", "mental"),
        ("Pediatric surgeon", "children"),
        ("Neurosurgeon", "neuro"),
        ("Surgeon", "surgery"),
        ("Dermatologist", "skin"),
        ("Obstetrician-gynecologist", "women"),
        ("Home health care service", "homecare"),
        ("Medical diagnostic imaging center", "diagnostics"),
        ("Holistic medicine practitioner", "other"),
    ],
)
def test_google_categories_map_to_a_filter_group(category, group):
    assert group_for(category) == group and group in GROUPS


def test_a_blank_category_falls_back_to_the_name():
    assert group_for("", "Digestive Liver Disease Clinic") == "clinic"


# --- nearest first, filter, paging -----------------------------------------------------------------------


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    ClinicListing.__table__.create(engine)
    with Session(engine) as session:
        for n, (title, specialty, lat, lon) in enumerate(
            [
                ("Far Skin", "skin", 33.74, 73.20),
                ("Near General", "general", 33.700, 73.060),
                ("Middle Skin", "skin", 33.71, 73.10),
                ("Nearest Hospital", "hospital", 33.6901, 73.0501),
            ]
        ):
            session.add(
                ClinicListing(
                    listing_key=f"k{n}",
                    title=title,
                    specialty=specialty,
                    latitude=lat,
                    longitude=lon,
                    source=SOURCE,
                    collected_on=date(2026, 12, 6),
                )
            )
        session.commit()
        yield session


def test_the_list_is_nearest_first_with_straight_line_distances(db):
    page = search.nearby(db, 33.69, 73.05, None, 20, 0)
    assert [i.name for i in page.items] == ["Nearest Hospital", "Near General", "Middle Skin", "Far Skin"]
    assert page.items[0].distance_km < page.items[1].distance_km < page.items[2].distance_km
    assert all(i.distance.startswith("straight-line distance") for i in page.items)
    assert (page.total, page.source, page.collected_on) == (4, SOURCE, date(2026, 12, 6))


def test_the_specialty_filter_keeps_the_counts_of_every_group(db):
    page = search.nearby(db, 33.69, 73.05, "skin", 20, 0)
    assert [i.name for i in page.items] == ["Middle Skin", "Far Skin"] and page.total == 2
    assert {s.key: s.count for s in page.specialties} == {"general": 1, "hospital": 1, "skin": 2}


def test_paging_slices_the_sorted_list(db):
    first, second = search.nearby(db, 33.69, 73.05, None, 2, 0), search.nearby(db, 33.69, 73.05, None, 2, 2)
    assert [i.name for i in first.items + second.items] == [
        "Nearest Hospital",
        "Near General",
        "Middle Skin",
        "Far Skin",
    ]


def test_the_notice_says_unverified_not_on_nora_and_call_directly(db):
    notice = search.nearby(db, 33.69, 73.05, None, 20, 0).notice.lower()
    for words in ("unverified", "not on nora", "call them directly"):
        assert words in notice


# --- the rules that must never break ---------------------------------------------------------------------

FORBIDDEN_WORDS = ("pmdc", "verified", "doctor_id", "request", "offer", "book", "appointment", "fee")


def test_the_response_has_no_pmdc_verified_request_or_booking_field():
    names = set(ClinicOut.model_fields) | set(ClinicPage.model_fields)
    assert [n for n in names if any(w in n for w in FORBIDDEN_WORDS)] == []


def test_the_table_is_linked_to_no_account_request_or_doctor():
    table = ClinicListing.__table__
    assert list(table.foreign_keys) == [], "a clinic listing must never point at a user, a doctor or a request"
    assert [
        c.name for c in table.columns if any(w in c.name for w in ("user", "doctor", "patient", "pmdc", "verified"))
    ] == []


def test_matching_and_the_request_flow_never_touch_the_clinic_directory():
    offenders = []
    for path in (BACKEND / "services" / "home_visits").glob("*.py"):
        text = path.read_text(encoding="utf-8")
        if "clinic_directory" in text or "ClinicListing" in text:
            offenders.append(path.name)
    assert offenders == []
    # The only thing in the router that reads it is the one read-only GET.
    router = (BACKEND / "routers" / "home_visits.py").read_text(encoding="utf-8")
    assert router.count("clinic_search.") == 1 and "ClinicListing" not in router


def test_the_clinic_route_is_a_read_only_patient_route():
    routes = [r for r in home_visits.router.routes if r.path.endswith("/clinics")]
    assert [sorted(r.methods) for r in routes] == [["GET"]]
    from dependencies import require_patient

    deps = {d.call for d in routes[0].dependant.dependencies}
    assert require_patient in deps


def test_the_import_script_writes_only_the_clinic_table():
    script = (BACKEND.parent / "scripts" / "import_clinic_directory.py").read_text(encoding="utf-8")
    for other in ("DoctorProfile", "User(", "HomeVisitRequest", "HomeVisitOffer", "pmdc_verified"):
        assert other not in script
