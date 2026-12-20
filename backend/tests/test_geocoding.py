import asyncio
from dataclasses import replace

import pytest

from services import geocoding
from services.geocoding import GeocodingUnavailable, Place

ITEM = {
    "lat": "33.6844",
    "lon": "73.0479",
    "display_name": "Shifa International Hospital, H-8/4, Islamabad, Islamabad Capital Territory, Pakistan",
    "address": {"hospital": "Shifa International Hospital", "city": "Islamabad", "country_code": "pk"},
}


class Fake:
    def __init__(self):
        self.searches = 0

    async def search(self, query):
        self.searches += 1
        return [Place("Shifa", "Shifa International Hospital, H-8/4, Islamabad", "Islamabad", 33.6844, 73.0479)]

    async def reverse(self, latitude, longitude):
        return Place("Clinic", "Some road, Lahore", "Lahore", latitude, longitude)


@pytest.fixture
def fake():
    provider = Fake()
    geocoding.set_provider(provider)
    yield provider
    geocoding.set_provider(geocoding.NominatimProvider())


def run(coro):
    return asyncio.run(coro)


def test_a_nominatim_result_becomes_a_place_with_clinic_name_address_and_city():
    place = geocoding._place(ITEM)
    assert place == Place(
        "Shifa International Hospital",
        "Shifa International Hospital, H-8/4, Islamabad, Islamabad Capital Territory",
        "Islamabad",
        33.6844,
        73.0479,
    )


def test_a_result_outside_pakistan_is_dropped():
    assert geocoding._place({**ITEM, "address": {"city": "Delhi", "country_code": "in"}}) is None
    assert geocoding._place({"lat": "x", "lon": "y"}) is None


def test_a_short_query_asks_nothing(fake):
    assert run(geocoding.search("  ab ")) == []
    assert fake.searches == 0


def test_a_repeated_search_is_served_from_the_cache(fake):
    run(geocoding.search("Shifa  Hospital"))
    run(geocoding.search("shifa hospital"))
    assert fake.searches == 1


def test_a_reverse_lookup_outside_pakistan_is_refused_without_asking(fake):
    assert run(geocoding.reverse(51.5, -0.12)) is None  # London
    assert run(geocoding.reverse(31.52, 74.35)).city == "Lahore"


def test_the_search_reports_unavailable_when_switched_off(monkeypatch):
    monkeypatch.setattr(geocoding, "settings", replace(geocoding.settings, geocoder_enabled=False))
    with pytest.raises(GeocodingUnavailable):
        run(geocoding.NominatimProvider().search("anything"))


def test_pakistan_box():
    assert geocoding.in_pakistan(33.68, 73.05) and not geocoding.in_pakistan(51.5, -0.12)
