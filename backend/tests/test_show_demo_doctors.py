"""SHOW_DEMO_DOCTORS (on by default): home visits only. Off hides the seeded demo doctors from the list and from automatic matching,
because both read the same query (services/home_visits/repository.doctor_rows). In-memory tables, no project database."""

from dataclasses import replace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from config import Settings, env_bool
from models import DoctorProfile, User
from services.home_visits import repository


def test_the_setting_is_on_by_default_and_reads_the_usual_on_and_off_words(monkeypatch):
    # On by default: until real doctors register, the demo doctors are the only ones who can accept a home-visit request.
    assert Settings().show_demo_doctors is True
    monkeypatch.delenv("SHOW_DEMO_DOCTORS", raising=False)
    assert env_bool("SHOW_DEMO_DOCTORS", Settings.show_demo_doctors) is True
    for off in ("0", "false", "no", "off"):
        monkeypatch.setenv("SHOW_DEMO_DOCTORS", off)
        assert env_bool("SHOW_DEMO_DOCTORS", Settings.show_demo_doctors) is False
    for on in ("1", "true", "yes", "on"):
        monkeypatch.setenv("SHOW_DEMO_DOCTORS", on)
        assert env_bool("SHOW_DEMO_DOCTORS", Settings.show_demo_doctors) is True


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    User.__table__.create(engine)
    DoctorProfile.__table__.create(engine)
    with Session(engine) as session:
        for number, (name, demo) in enumerate([("Real Doctor", False), ("Demo Doctor", True)], start=1):
            session.add(
                User(
                    id=number,
                    email=f"{number}@example.com",
                    hashed_password="x",
                    full_name=name,
                    role="DOCTOR",
                    is_active=True,
                )
            )
            session.add(
                DoctorProfile(
                    user_id=number,
                    pmdc_number=f"{number}000",
                    specialization="General Physician",
                    hospital_name="Clinic",
                    verification_status="approved",
                    home_visits_enabled=True,
                    base_latitude=33.7,
                    base_longitude=73.0,
                    service_radius_km=10,
                    is_demo=demo,
                )
            )
        session.commit()
        yield session


def names(db) -> list[str]:
    return sorted(user.full_name for user, _ in repository.doctor_rows(db))


def test_with_the_setting_on_real_and_demo_doctors_are_both_offered(db, monkeypatch):
    monkeypatch.setattr(repository, "settings", replace(repository.settings, show_demo_doctors=True))
    assert names(db) == ["Demo Doctor", "Real Doctor"]


def test_with_the_setting_off_demo_doctors_are_never_listed_or_matched(db, monkeypatch):
    monkeypatch.setattr(repository, "settings", replace(repository.settings, show_demo_doctors=False))
    assert names(db) == ["Real Doctor"]
    # Automatic matching and the list use this same query; a chosen doctor must be one of its rows.
    assert [user.full_name for user, _ in repository.doctor_rows(db, ids=[2])] == []
