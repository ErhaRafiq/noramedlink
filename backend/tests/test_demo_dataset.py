"""The synthetic demo dataset (services/demo_dataset): counts, safety of the made-up identifiers, geography, schedules,
and the consistency of the appointments and home visits. Pure: no database, no network."""

import importlib.util
import random
from collections import Counter
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from services import audit, clock, notifications, pmdc
from services.demo_dataset import SEED, build_dataset, names
from services.demo_dataset.doctors import build_doctors
from services.demo_dataset.homevisits import REASONS, STATUS_COUNTS
from services.demo_dataset.patients import build_patients
from services.demo_dataset.places import CITIES, CITY_BY_NAME, SPECIALTY_COUNTS, UNCOVERED_TOWNS
from services.home_visits import gate, geo, suitability
from services.home_visits.availability import availability_state

AS_OF = datetime(2026, 11, 28, 12, 0, tzinfo=UTC)
ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def data():
    spec = importlib.util.spec_from_file_location(
        "icse_generator", ROOT / "scripts" / "icse_bench" / "generate_patients.py"
    )
    generator = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(generator)
    return build_dataset(AS_OF, generator.lab, generator.LABS)


# ---- doctors -------------------------------------------------------------------------------------------------------


def test_600_doctors_with_the_planned_numbers_per_city_and_specialty(data):
    assert len(data.doctors) == 600 == sum(c.doctors for c in CITIES)
    per_city = Counter(d.city for d in data.doctors)
    assert per_city == {c.name: c.doctors for c in CITIES}
    for city in CITIES:
        got = Counter(d.specialty for d in data.doctors if d.city == city.name)
        assert (
            tuple(
                got[s]
                for s in (
                    "General Physician",
                    "Pediatrician",
                    "Dermatologist",
                    "Endocrinologist",
                    "Gastroenterologist",
                    "Psychiatrist",
                )
            )
            == SPECIALTY_COUNTS[city.name]
        )
    assert Counter(d.specialty for d in data.doctors) == {
        "General Physician": 300, "Pediatrician": 90, "Dermatologist": 60, "Endocrinologist": 50, "Gastroenterologist": 55, "Psychiatrist": 45,
    }  # fmt: skip


def test_every_specialty_is_one_the_home_visit_suitability_table_allows(data):
    assert all(suitability.is_suitable(suitability.specialty_of(d.specialty)) for d in data.doctors)
    assert all(suitability.specialty_of(d.specialty) == d.specialty for d in data.doctors)


def test_demo_pmdc_numbers_are_unique_seven_digit_and_in_the_reserved_range(data):
    numbers = [d.pmdc_number for d in data.doctors]
    assert len(set(numbers)) == 600
    for d in data.doctors:
        assert pmdc.normalize_registration(d.pmdc_number) == d.pmdc_number  # already in the register's form
        assert pmdc.is_reserved_for_demo(d.pmdc_number)
        assert int(d.pmdc_number.split("-")[0]) in range(9_900_001, 9_900_601)
    suffixes = {d.city: d.pmdc_number.split("-")[1] for d in data.doctors}
    assert suffixes["Karachi"] == "S" and suffixes["Hyderabad"] == "S" and suffixes["Peshawar"] == "N"
    assert suffixes["Quetta"] == "B" and suffixes["Islamabad"] == "P" and suffixes["Lahore"] == "P"


def test_names_emails_and_phones_are_obviously_made_up(data):
    for d in data.doctors:
        assert d.full_name.startswith("[DEMO] Dr. ") and d.email.endswith("@demo.noramedlink.test")
        assert d.phone.startswith("0300-0000") and len(d.phone.replace("-", "")) == 11
        assert d.hospital.startswith("DEMO clinic")
    assert len({d.email for d in data.doctors}) == 600 and len({d.full_name for d in data.doctors}) == 600
    assert all(names.is_demo_email(d.email) for d in data.doctors)


def test_every_base_is_a_real_neighbourhood_inside_its_city_with_a_five_to_twenty_km_radius(data):
    for d in data.doctors:
        city = CITY_BY_NAME[d.city]
        area = next(a for a in city.areas if a.name == d.area)
        assert geo.validate_coordinates(d.latitude, d.longitude)
        assert geo.haversine_km(d.latitude, d.longitude, area.lat, area.lon) <= 0.75  # centroid plus the scatter
        assert geo.haversine_km(d.latitude, d.longitude, city.lat, city.lon) <= city.max_span_km
        assert 5 <= d.radius_km <= 20


def test_neighbourhood_centroids_are_inside_their_city(data):
    for city in CITIES:
        for area in city.areas:
            assert geo.haversine_km(area.lat, area.lon, city.lat, city.lon) <= city.max_span_km, (city.name, area.name)
        assert len({a.name for a in city.areas}) == len(city.areas)


def test_there_are_several_doctors_within_five_km_of_every_islamabad_and_rawalpindi_area(data):
    for name in ("Islamabad", "Rawalpindi"):
        for area in CITY_BY_NAME[name].areas:
            near = [d for d in data.doctors if geo.haversine_km(d.latitude, d.longitude, area.lat, area.lon) <= 5]
            assert len(near) >= 8, (name, area.name, len(near))


def test_uncovered_towns_have_no_doctor_whose_radius_reaches_them(data):
    for town, lat, lon in UNCOVERED_TOWNS:
        assert all(geo.haversine_km(lat, lon, d.latitude, d.longitude) > d.radius_km for d in data.doctors), town


def test_fees_experience_and_qualifications_are_plausible(data):
    for d in data.doctors:
        assert 200 <= d.consultation_fee <= d.home_fee <= 100_000 and d.home_fee % 100 == 0
        assert 1 <= d.years <= 35 and (d.specialty == "General Physician" or d.years >= 6)
        assert d.qualifications.startswith("MBBS")
    assert max(d.home_fee for d in data.doctors) <= 6_900 and min(d.home_fee for d in data.doctors) >= 1_200


def test_languages_follow_the_city(data):
    assert all(
        d.languages[0] == "Urdu" and set(d.languages) <= {"Urdu", "English", "Punjabi", "Pashto", "Sindhi"}
        for d in data.doctors
    )

    def share(city: str, lang: str) -> float:
        return sum(lang in d.languages for d in data.doctors if d.city == city) / CITY_BY_NAME[city].doctors

    assert (
        share("Peshawar", "Pashto") >= 0.75
        and share("Hyderabad", "Sindhi") >= 0.70
        and share("Lahore", "Punjabi") >= 0.70
    )
    assert sum("English" in d.languages for d in data.doctors) / 600 >= 0.85


def test_both_genders_everywhere_in_a_realistic_split(data):
    male = sum(d.gender == "male" for d in data.doctors) / 600
    assert 0.48 <= male <= 0.62
    for city in ("Islamabad", "Rawalpindi", "Lahore", "Karachi"):
        genders = {d.gender for d in data.doctors if d.city == city}
        assert genders == {"male", "female"}
    for specialty in ("General Physician", "Pediatrician"):
        assert {d.gender for d in data.doctors if d.specialty == specialty} == {"male", "female"}


def test_schedules_are_varied_and_some_doctors_are_off(data):
    patterns = Counter(d.pattern for d in data.doctors)
    assert set(patterns) == {"24h", "day", "evening", "split", "off"}
    assert 0.06 <= patterns["off"] / 600 <= 0.14 and 0.14 <= patterns["24h"] / 600 <= 0.22
    for d in data.doctors:
        assert d.windows and all(start < end for _day, start, end in d.windows)
        assert d.enabled is (d.pattern != "off")
    for city in ("Islamabad", "Rawalpindi"):
        assert sum(d.pattern == "24h" for d in data.doctors if d.city == city) >= 15


def test_islamabad_and_rawalpindi_always_have_doctors_on_duty_at_any_hour_of_any_day(data):
    for city in ("Islamabad", "Rawalpindi"):
        mine = [d for d in data.doctors if d.city == city and d.enabled]
        for day in range(7):
            for hour in range(0, 24, 3):
                moment = datetime(2026, 11, 23 + day, hour, 0, tzinfo=clock.zone())
                on = sum(availability_state([(w[0], w[1], w[2]) for w in d.windows], moment) == "now" for d in mine)
                assert on >= 8, (city, day, hour, on)


def test_the_demo_login_doctor_is_a_general_physician_on_duty_around_the_clock(data):
    doctor = data.doctors[0]
    assert doctor.login and doctor.index == 1 and doctor.city == "Islamabad" and doctor.specialty == "General Physician"
    assert doctor.pattern == "24h" and doctor.enabled and sum(d.login for d in data.doctors) == 1


def test_building_the_doctors_twice_gives_the_same_doctors():
    a, b = build_doctors(random.Random("x")), build_doctors(random.Random("x"))
    assert [(d.email, d.latitude, d.longitude, d.home_fee, d.pattern, d.languages) for d in a] == [
        (d.email, d.latitude, d.longitude, d.home_fee, d.pattern, d.languages) for d in b
    ]


# ---- patients ---------------------------------------------------------------------------------------------------------


def test_500_patients_with_children_adults_and_the_elderly(data):
    patients = data.patients
    assert len(patients) == 500 and len({p.email for p in patients}) == 500 and len({p.cnic for p in patients}) == 500
    children = sum(p.age < 18 for p in patients) / 500
    seniors = sum(p.age >= 65 for p in patients) / 500
    assert 0.13 <= children <= 0.23 and 0.09 <= seniors <= 0.19
    assert 0.44 <= sum(p.gender == "female" for p in patients) / 500 <= 0.56
    assert min(p.age for p in patients) < 1 and max(p.age for p in patients) > 80
    assert all(p.full_name.startswith("[DEMO] ") and names.is_demo_email(p.email) for p in patients)
    assert all(p.phone.startswith("0300-0001") and p.cnic.startswith("00000-") for p in patients)
    first = patients[0]
    assert first.login and first.city == "Islamabad" and first.age >= 18


def test_weights_and_heights_fit_the_database_checks_and_the_age(data):
    for p in data.patients:
        assert p.measurements and 1 <= len(p.measurements) <= 5
        days = [m.days_ago for m in p.measurements]
        assert days == sorted(days, reverse=True) and min(days) >= 1
        for m in p.measurements:
            assert m.weight_kg is None or 2 <= m.weight_kg <= 350
            assert m.height_cm is None or 40 <= m.height_cm <= 250
        assert p.measurements[0].height_cm is not None  # the first reading has both
        first = p.measurements[0]
        if p.age >= 18:
            bmi = first.weight_kg / (first.height_cm / 100) ** 2
            assert 12 <= bmi <= 55, (p.index, bmi)
        if p.age < 1:
            assert first.weight_kg < 15 and first.height_cm < 90


def test_pregnancy_statuses_exist_only_for_women_of_child_bearing_age_and_never_stale(data):
    set_ = [p for p in data.patients if p.pregnancy]
    assert 20 <= len(set_) <= 60
    for p in set_:
        assert p.gender == "female" and 18 <= p.age <= 45
        status, ago = p.pregnancy
        assert status in ("pregnant", "not_pregnant") and (ago <= 150 if status == "pregnant" else ago <= 400)
    assert {p.pregnancy[0] for p in set_} == {"pregnant", "not_pregnant"}


def test_allergies_and_conditions_are_valid_and_age_appropriate(data):
    with_entries = [p for p in data.patients if p.entries]
    assert 0.28 <= len(with_entries) / 500 <= 0.42
    for p in with_entries:
        for e in p.entries:
            assert e.kind in ("allergy", "diagnosis", "chronic_condition") and (
                e.severity is None or e.kind == "allergy"
            )
            assert e.severity in (None, "mild", "moderate", "severe") and e.since < AS_OF.date()
        if p.age < 18:
            assert {e.name for e in p.entries if e.kind != "allergy"} <= {"Bronchial asthma"}
        assert len({(e.kind, e.name) for e in p.entries}) == len(p.entries)


def test_vitals_medicines_and_reminders_have_realistic_totals(data):
    patients = data.patients
    assert 1_800 <= sum(len(p.vitals) for p in patients) <= 2_400
    assert all(not p.vitals for p in patients if p.age < 18)
    assert 250 <= sum(len(p.detailed_vitals) for p in patients) <= 400
    meds = [m for p in patients for m in p.medications]
    assert 520 <= len(meds) <= 680 and sum(m.reminder for m in meds) == 400
    assert all(m.name and m.dosage and m.instructions for m in meds)
    for p in patients:
        if any(e.name == "Penicillin" for e in p.entries):
            assert all(m.name != "Amoxicillin" for m in p.medications)  # nobody is given what they are allergic to
        for _ago, bp, sugar in p.vitals:
            systolic, diastolic = (int(x) for x in bp.split("/"))
            assert 80 <= systolic <= 220 and 40 <= diastolic <= 130 and sugar.endswith("mg/dL")


# ---- appointments ---------------------------------------------------------------------------------------------------


def test_2000_appointments_in_the_planned_mix(data):
    appointments = data.appointments
    assert len(appointments) == 2000
    assert Counter(a.status for a in appointments) == {
        "BOOKED": 700,
        "COMPLETED": 800,
        "CANCELLED": 300,
        "NO_SHOW": 200,
    }
    for a in appointments:
        if a.status == "BOOKED":
            assert a.start > AS_OF
        if a.status in ("COMPLETED", "NO_SHOW"):
            assert a.start < AS_OF
        assert a.created_at <= AS_OF and a.mode in ("in_clinic", "online", "home")


def test_no_double_bookings_and_every_visit_is_inside_the_doctors_hours(data):
    by_doctor = {d.index: d for d in data.doctors}
    seen_d, seen_p = set(), set()
    for a in data.appointments:
        doctor = by_doctor[a.doctor_index]
        patient = data.patients[a.patient_index - 1]
        assert doctor.city == patient.city  # patients see doctors in their own city
        local = a.start.astimezone(clock.zone())
        assert any(w[0] == local.weekday() and w[1] <= local.time() < w[2] for w in doctor.windows), (
            doctor.pattern,
            local,
        )
        if a.mode == "online":
            assert "online" in doctor.modes
        if a.status != "CANCELLED":
            assert (a.doctor_index, a.start) not in seen_d and (a.patient_index, a.start) not in seen_p
            seen_d.add((a.doctor_index, a.start))
            seen_p.add((a.patient_index, a.start))


def test_payments_are_in_a_realistic_mix_and_follow_the_appointment(data):
    paid = [a for a in data.appointments if a.payment]
    assert 0.78 <= len(paid) / 2000 <= 0.86
    by_doctor = {d.index: d for d in data.doctors}
    statuses = Counter(a.payment.status for a in paid)
    assert set(statuses) == {"PAID", "PENDING", "REFUNDED", "REFUND_PENDING", "REFUND_FAILED"}
    assert 0.55 <= statuses["PAID"] / len(paid) <= 0.80
    for a in paid:
        assert a.payment.amount == by_doctor[a.doctor_index].consultation_fee >= 200
        if a.payment.status in ("REFUNDED", "REFUND_PENDING", "REFUND_FAILED"):
            assert a.status == "CANCELLED" and a.payment.paid_at is not None
        if a.status in ("COMPLETED", "NO_SHOW"):
            assert a.payment.status == "PAID"
        assert (a.payment.refunded_at is not None) == (a.payment.status == "REFUNDED")
        assert a.payment_status == a.payment.status
    assert all(a.payment_status == "PENDING" for a in data.appointments if not a.payment)


def test_ratings_come_only_from_completed_visits_and_are_not_all_five_stars(data):
    rated = [a for a in data.appointments if a.review]
    assert all(a.status == "COMPLETED" for a in rated) and 0.62 <= len(rated) / 800 <= 0.78
    counts = Counter(a.review.rating for a in rated)
    assert set(counts) == {1, 2, 3, 4, 5} and counts[5] < 0.65 * len(rated)
    assert all(a.review.created_at > a.start and a.review.created_at <= AS_OF for a in rated)
    assert len({a.doctor_index for a in rated}) >= 150  # many doctors end up with a real rating; the rest have none


# ---- home visits -------------------------------------------------------------------------------------------------------


def test_294_home_visits_in_every_status_but_offered(data):
    visits = data.home_visits
    assert len(visits) == sum(n for _s, n in STATUS_COUNTS) == 294
    assert Counter(h.status for h in visits) == dict(STATUS_COUNTS) and "offered" not in {h.status for h in visits}


def test_reasons_pass_the_emergency_gate_and_point_to_the_intended_specialty():
    answers = {q["id"]: False for q in gate.checklist()}
    for specialty, reasons in REASONS.items():
        for reason in reasons:
            result = gate.assess(reason, answers)
            assert result.allowed and result.specialty == specialty, (reason, result.status, result.specialty)


def test_live_visits_never_share_a_doctor_or_a_patient_and_never_use_the_demo_login_doctor(data):
    live = [h for h in data.home_visits if h.status in ("accepted", "en_route", "arrived", "completed")]
    assert len(live) == 34 and len({h.doctor_index for h in live}) == 34 and len({h.patient_index for h in live}) == 34
    assert all(h.doctor_index != 1 and h.patient_index != 1 for h in live)
    assert all(h.last_moment() <= AS_OF for h in live)


def test_every_visit_has_ordered_times_valid_places_and_the_fields_its_status_needs(data):
    for h in data.home_visits:
        assert geo.validate_coordinates(h.latitude, h.longitude) and h.created_at <= AS_OF and h.last_moment() <= AS_OF
        steps = [
            t for t in (h.created_at, h.accepted_at, h.en_route_at, h.arrived_at, h.completed_at, h.closed_at) if t
        ]
        assert steps == sorted(steps)
        assert (h.status == "closed") == (h.closed_at is not None) == (h.findings is not None)
        if h.status in ("closed", "completed", "arrived", "en_route", "accepted"):
            assert h.doctor_index is not None and h.accepted_at is not None and h.ended_at is None
        if h.status in ("cancelled", "declined", "expired", "no_doctor_found", "referred_emergency"):
            assert h.ended_at is not None and h.ended_reason
        assert (h.eta_minutes is None) or (h.en_route_at is not None and 1 <= h.eta_minutes <= 240)
        assert h.phone.startswith("0300-0001") and len(h.address_text) >= 5 and h.mode in ("auto", "choose")


def test_offers_follow_the_rules_of_the_service(data):
    by_doctor = {d.index: d for d in data.doctors}
    for h in data.home_visits:
        assert len(h.offers) <= 5
        assert [o.position for o in h.offers] == list(range(1, len(h.offers) + 1))
        assert len({o.doctor_index for o in h.offers}) == len(h.offers)  # nobody is offered it twice
        assert sum(o.outcome == "accepted" for o in h.offers) == (1 if h.doctor_index and h.accepted_at else 0)
        for o in h.offers:
            doctor = by_doctor[o.doctor_index]
            assert o.distance_km <= doctor.radius_km and doctor.enabled and 0 < o.score <= 1
            assert h.preferred_gender in (None, doctor.gender)
            assert o.expires_at - o.offered_at == (timedelta(minutes=2) if h.mode == "auto" else timedelta(minutes=10))
            assert o.responded_at is None or o.offered_at < o.responded_at <= o.expires_at
        if h.mode == "choose":
            assert len(h.offers) == 1
    assert sum(1 for h in data.home_visits if h.status == "no_doctor_found" and not h.offers) == 10


def test_audit_and_notification_vocabulary_is_the_apps_own(data):
    for h in data.home_visits:
        assert h.events[0].audit_action == "home_visit.request"
        for e in h.events:
            assert e.audit_action is None or e.audit_action in audit.ACTIONS
            if e.notify:
                audience, _index, kind, title, body = e.notify
                assert (
                    audience in ("patient", "doctor")
                    and notifications.category_of(kind) == "home_visits"
                    and title
                    and body
                )
        keys = [(e.notify[0], e.notify[1], e.notify_key) for e in h.events if e.notify]
        assert len(keys) == len(set(keys))  # a notification is told once (the dedupe key)
    actions = {e.audit_action for h in data.home_visits for e in h.events}
    assert {"home_visit.request", "home_visit.offer", "home_visit.accept", "home_visit.decline", "home_visit.en_route",
            "home_visit.arrive", "home_visit.complete", "home_visit.close", "home_visit.cancel", "home_visit.escalate",
            "home_visit.expire", "home_visit.no_doctor"} <= actions  # fmt: skip


def test_emergency_referrals_carry_the_1122_notice(data):
    referred = [h for h in data.home_visits if h.status == "referred_emergency"]
    assert len(referred) == 20
    for h in referred:
        notice = [e.notify for e in h.events if e.notify and e.notify[2] == "home_visit_emergency"]
        assert len(notice) == 1 and "1122" in notice[0][4]


# ---- reports ------------------------------------------------------------------------------------------------------------


def test_1000_text_only_synthetic_lab_reports_spread_over_time(data):
    reports = data.reports
    assert len(reports) == 1000 and len({r.file_name for r in reports}) == 1000
    for r in reports:
        assert "SYNTHETIC TEST REPORT" in r.text and "LABORATORY REPORT" in r.text
        assert data.patients[r.patient_index - 1].age >= 18 and r.uploaded_at <= AS_OF
        assert r.validation["status"] in ("SAFE", "CAUTION", "HIGH_RISK") and r.patient_summary
    days = [(AS_OF - r.uploaded_at).days for r in reports]
    assert max(days) > 450 and min(days) < 30  # spread across the period, not bunched
    assert len({r.validation["status"] for r in reports}) >= 2  # a mix of results, not all alike
    assert len({r.patient_index for r in reports}) > 250


def test_the_seed_constant_and_streams_are_stable(data):
    assert SEED == 20261128
    other = build_patients(random.Random(f"{SEED}-patients"), AS_OF.date())
    assert [(p.email, p.age, p.gender) for p in other] == [(p.email, p.age, p.gender) for p in data.patients]


# ---- signing in with a demo address ------------------------------------------------------------------------------


def test_the_demo_domain_can_sign_in_and_no_other_reserved_domain_can():
    from pydantic import ValidationError

    from schemas import LoginRequest, SignupRequest

    assert (
        LoginRequest(email="Patient-0001@Demo.NoramedLink.test", password="x").email
        == "patient-0001@demo.noramedlink.test"
    )
    assert LoginRequest(email="a@example.com", password="x").email == "a@example.com"
    for refused in (
        "x@evil.test",
        "x@sub.demo.noramedlink.test",
        "x@demo.noramedlink.test.evil.test",
        "@demo.noramedlink.test",
        "a b@demo.noramedlink.test",
        "x@localhost",
    ):
        with pytest.raises(ValidationError):
            LoginRequest(email=refused, password="x")
    fields = {"role": "patient", "full_name": "Test Person", "password": "Passw0rd!long", "confirm_password": "Passw0rd!long",
              "phone": "0300 1234567", "date_of_birth": "1990-01-01", "gender": "female"}  # fmt: skip
    assert (
        SignupRequest(email="x@example.com", **fields).email == "x@example.com"
    )  # the form is valid with a normal address
    with pytest.raises(ValidationError):  # and signup keeps refusing the reserved domain
        SignupRequest(email="x@demo.noramedlink.test", **fields)
