"""Address search for a doctor's clinic, behind one small interface so the provider can be swapped.

The default provider is OpenStreetMap Nominatim (free, no key). Rules kept here, not in the router:
- a proper User-Agent (settings.geocoder_user_agent) on every call;
- at most one request a second to the provider for the whole server (a lock and a minimum gap), and an in-memory
  cache, so a repeated search costs nothing;
- Pakistan only: searches are restricted with countrycodes=pk and a reverse lookup outside Pakistan is refused;
- only what the doctor typed, or the coordinates of the spot they picked, is sent. Nothing else leaves the server.
Off with GEOCODER_ENABLED=0 and in test runs (DISABLE_PAID_SERVICES), where every call reports "unavailable".
"""

import asyncio
import logging
import re
import time
from dataclasses import dataclass
from typing import Protocol

import httpx

from config import settings

logger = logging.getLogger("nora.geocoding")

MIN_QUERY = 3
MAX_QUERY = 120
MIN_INTERVAL_SECONDS = 1.1  # the provider allows one request a second
CACHE_SECONDS = 3600
CACHE_MAX = 500
# A rough box around Pakistan, to refuse coordinates that are clearly elsewhere.
PAKISTAN_BOX = (23.5, 37.2, 60.8, 77.9)  # south, north, west, east


class GeocodingUnavailable(Exception):
    """The address search is switched off or the provider could not be reached."""


@dataclass(frozen=True)
class Place:
    name: str
    address: str
    city: str
    latitude: float
    longitude: float


class Provider(Protocol):
    async def search(self, query: str) -> list[Place]: ...

    async def reverse(self, latitude: float, longitude: float) -> Place | None: ...


def in_pakistan(latitude: float, longitude: float) -> bool:
    south, north, west, east = PAKISTAN_BOX
    return south <= latitude <= north and west <= longitude <= east


def _city(address: dict) -> str:
    for key in ("city", "town", "village", "municipality", "city_district", "county", "state_district"):
        if address.get(key):
            return str(address[key])
    return ""


def _name(item: dict) -> str:
    address = item.get("address") or {}
    for key in ("hospital", "clinic", "doctors", "healthcare", "amenity", "building", "shop", "office"):
        if address.get(key):
            return str(address[key])
    return str(item.get("name") or "")


def _place(item: dict) -> Place | None:
    address = item.get("address") or {}
    if str(address.get("country_code", "pk")).lower() != "pk":
        return None
    try:
        lat, lon = float(item["lat"]), float(item["lon"])
    except (KeyError, TypeError, ValueError):
        return None
    full = re.sub(r",\s*Pakistan\s*$", "", str(item.get("display_name") or ""))
    return Place(name=_name(item), address=full, city=_city(address), latitude=round(lat, 6), longitude=round(lon, 6))


class NominatimProvider:
    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self._last = 0.0

    async def _get(self, path: str, params: dict) -> object:
        if not settings.geocoder_enabled or settings.paid_services_disabled:
            raise GeocodingUnavailable("Address search is switched off.")
        async with self._lock:  # one request at a time, at least MIN_INTERVAL apart
            wait = self._last + MIN_INTERVAL_SECONDS - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            try:
                async with httpx.AsyncClient(timeout=10) as client:
                    response = await client.get(
                        f"{settings.geocoder_url.rstrip('/')}{path}",
                        params={**params, "format": "jsonv2", "addressdetails": 1},
                        headers={"User-Agent": settings.geocoder_user_agent, "Accept-Language": "en"},
                    )
                    response.raise_for_status()
                    return response.json()
            except (httpx.HTTPError, ValueError) as error:
                logger.warning("address search failed: %s", type(error).__name__)  # never the query itself
                raise GeocodingUnavailable("Address search is not available right now.") from error
            finally:
                self._last = time.monotonic()

    async def search(self, query: str) -> list[Place]:
        data = await self._get("/search", {"q": query, "countrycodes": "pk", "limit": 6})
        items = data if isinstance(data, list) else []
        return [p for p in map(_place, items) if p]

    async def reverse(self, latitude: float, longitude: float) -> Place | None:
        data = await self._get("/reverse", {"lat": latitude, "lon": longitude, "zoom": 18})
        return _place(data) if isinstance(data, dict) and "lat" in data else None


_provider: Provider = NominatimProvider()
_cache: dict[tuple, tuple[float, object]] = {}


def set_provider(provider: Provider) -> None:
    """Swap the provider (tests, or another service later) and forget what was cached."""
    global _provider
    _provider = provider
    _cache.clear()


def _cached(key: tuple):
    hit = _cache.get(key)
    if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
        return hit[1]
    return None


def _remember(key: tuple, value: object) -> object:
    if len(_cache) >= CACHE_MAX:
        _cache.pop(next(iter(_cache)))
    _cache[key] = (time.monotonic(), value)
    return value


def clean_query(text: str) -> str:
    return " ".join(text.split())[:MAX_QUERY]


async def search(query: str) -> list[Place]:
    query = clean_query(query)
    if len(query) < MIN_QUERY:
        return []
    key = ("s", query.lower())
    hit = _cached(key)
    if hit is not None:
        return hit  # type: ignore[return-value]
    return _remember(key, await _provider.search(query))  # type: ignore[return-value]


async def reverse(latitude: float, longitude: float) -> Place | None:
    if not in_pakistan(latitude, longitude):
        return None
    key = ("r", round(latitude, 4), round(longitude, 4))
    hit = _cached(key)
    if hit is not None:
        return hit  # type: ignore[return-value]
    place = await _provider.reverse(latitude, longitude)
    return _remember(key, place) if place else None  # type: ignore[return-value]
