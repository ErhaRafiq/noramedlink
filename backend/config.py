"""Backend settings, read once from the environment.

Only what differs between machines comes from the environment (the project-root .env.example
lists it all): the database, secrets and keys, the website's address and two switches. Everything
else is a fixed default below, changed in code, not in .env.

One .env file for the whole project: the project-root .env. Variables already set in the
environment win over it (on Render they come from the dashboard; there is no .env there).
A blank value counts as unset and falls back to the default.
"""

import os
from dataclasses import dataclass, field, replace
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent

load_dotenv(PROJECT_ROOT / ".env")

_TRUE_VALUES = {"1", "true", "yes", "on"}
_FALSE_VALUES = {"0", "false", "no", "off"}


def env_str(name: str, default: str = "", *, strip_quotes: bool = False) -> str:
    value = (os.getenv(name) or "").strip()
    if strip_quotes:
        value = value.strip('"').strip("'")
    return value or default


def env_bool(name: str, default: bool) -> bool:
    value = env_str(name).lower()
    if value in _TRUE_VALUES:
        return True
    if value in _FALSE_VALUES:
        return False
    return default


@dataclass(frozen=True)
class Settings:
    # Database
    database_url: str = ""  # empty: local SQLite fallback (development only)
    db_pool_recycle_seconds: int = 1800
    db_pool_size: int = 5
    db_max_overflow: int = 10
    db_pool_timeout_seconds: int = 30

    # Files
    upload_dir: str = "uploads"
    max_upload_mb: int = 25  # phone photos and HEIC are often over 10 MB; the web proxy and Caddy allow a little more

    # Auth
    jwt_secret: str = ""  # empty: a random per-process secret (tokens die on restart)
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15  # short; the refresh token (services/sessions.py) renews it
    admin_invite_code: str = ""
    frontend_origin: str = "http://localhost:3000"

    # AI: one key. DISABLE_PAID_SERVICES=1 (test runs) ignores every AI
    # and Stripe key, so tests never call an outside service even when .env has keys.
    paid_services_disabled: bool = False
    ai_api_key: str = ""  # one key: Gemini, OpenAI or Claude (services/ai_client.py picks by prefix)
    biobert_enabled: bool = True  # off on small hosts: BioBERT needs about 1 GB of memory
    biobert_model: str = "d4data/biomedical-ner-all"

    # Local OCR (services/local_ocr.py)
    ocr_model_dir: str = "models"  # model cache, relative to backend/

    # Rate limits ("<count>/<second|minute|hour|day>"); see rate_limit.py
    rate_limit_enabled: bool = True
    rate_limit_storage_uri: str = "memory://"
    rate_limit_default: str = "200/minute"
    rate_limit_login: str = "20/minute"
    rate_limit_login_account: str = "5/minute"
    rate_limit_signup: str = "5/minute"
    rate_limit_upload: str = "10/minute"
    rate_limit_ai: str = "10/minute"
    rate_limit_access_code: str = "10/minute"
    rate_limit_payment: str = "10/minute"
    rate_limit_symptoms: str = "20/minute"  # per IP: the public symptom checker
    rate_limit_places: str = "30/minute"  # per doctor: address search and reverse lookup
    rate_limit_pmdc: str = "20/minute"  # per admin: lookups on the PMDC public register
    rate_limit_email: str = "5/minute"  # per IP: endpoints that cause an email (forgot password, resend)
    rate_limit_home_visit: str = "10/minute"  # per user: sending or searching for a home visit
    trusted_proxy_ips: list[str] = field(default_factory=lambda: ["127.0.0.1", "::1"])

    # Payments (Stripe Checkout, the hosted payment page). Test keys (sk_test_...) take no real money.
    stripe_secret_key: str = ""  # empty: online payment is off (checkout answers 503)
    stripe_webhook_secret: str = ""  # whsec_...: verifies that webhook calls come from Stripe
    payment_currency: str = "pkr"

    # PMDC register lookup (admin doctor verification). The same free public search the PMDC website uses.
    # Only the registration number is sent. Off in test runs (DISABLE_PAID_SERVICES) like every outside call.
    pmdc_lookup_enabled: bool = True
    # Home visits only: on by default, because until real doctors register the seeded demo doctors are the only ones who can accept a
    # request. SHOW_DEMO_DOCTORS=0 hides them from the list and from automatic matching.
    show_demo_doctors: bool = True
    pmdc_lookup_url: str = "https://hospitals-inspections.pmdc.pk/api/DRC/GetData"
    pmdc_lookup_timeout: float = 10.0  # seconds

    # Email through Resend (services/email_client.py). Empty key: nothing is sent, and the app works without it.
    # The sender's domain must be verified in Resend. Off in test runs (DISABLE_PAID_SERVICES) like every outside call.
    resend_api_key: str = ""
    email_from: str = "Nora MedLink <noreply@noramedlink.online>"
    email_reply_to: str = ""  # optional: where a reply goes (the from address is a no-reply)
    email_reminder_minutes: int = 5  # how long before an appointment the reminder email goes

    # Push notifications to the phone app through Expo's push service (services/push.py). Off unless PUSH_ENABLED is set:
    # nothing is sent in development or tests. The optional access token only tightens who may send to the project.
    push_enabled: bool = False
    # MedGemma (services/medgemma_client.py): the physician summary's wording, written in the background by a model that
    # runs on this server (llama.cpp). Off by default; with it off nothing here is called and the summary is unchanged.
    medgemma_enabled: bool = False
    # Address search for a doctor's clinic (services/geocoding.py). One provider behind one small service; OpenStreetMap
    # Nominatim by default (no key). Only what the doctor types, or the spot they pick, is sent. Off in test runs.
    geocoder_enabled: bool = True
    geocoder_url: str = "https://nominatim.openstreetmap.org"
    geocoder_user_agent: str = "NoraMedLink/1.0 (academic prototype; clinic address search)"
    medgemma_url: str = "http://127.0.0.1:8080"  # the llama.cpp server; refused unless it is on this machine or network
    medgemma_timeout_seconds: int = 300
    # Reading a picture (X-ray, or a photo OCR could not read) on a CPU takes minutes, so it has its own, longer limit.
    medgemma_image_timeout_seconds: int = 900
    medgemma_label: str = "AI-generated (MedGemma), not clinically validated"
    expo_push_url: str = "https://exp.host/--/api/v2/push/send"
    expo_access_token: str = ""

    # Body weight in the clinical modules (services/body_measurements.py). These are app rules (demo), not
    # clinical standards: how old a weight or creatinine may be before a check that needs it is skipped.
    weight_max_age_days_adult: int = 90
    weight_max_age_days_child: int = 30  # under 18: children grow, so a reading goes out of date sooner
    creatinine_max_age_days: int = 90  # for the Cockcroft-Gault display
    pregnancy_status_max_months: int = 10  # a "pregnant" status older than this counts as not recorded

    # The patient's local calendar for date-only values (services/clock.py). Timestamps stay in UTC.
    app_timezone: str = "Asia/Karachi"

    # Logging
    log_level: str = "INFO"


def database_url(url: str) -> str:
    """Hosts such as Render hand out postgres://; SQLAlchemy only accepts postgresql://."""
    return "postgresql://" + url[len("postgres://") :] if url.startswith("postgres://") else url


def load_settings() -> Settings:
    return Settings(
        database_url=database_url(env_str("DATABASE_URL", strip_quotes=True)),
        jwt_secret=env_str("JWT_SECRET_KEY"),
        admin_invite_code=env_str("ADMIN_INVITE_CODE"),
        frontend_origin=env_str("FRONTEND_ORIGIN", Settings.frontend_origin),
        paid_services_disabled=env_bool("DISABLE_PAID_SERVICES", False),
        ai_api_key=env_str("AI_API_KEY"),
        biobert_enabled=env_bool("BIOBERT_ENABLED", True),
        stripe_secret_key=env_str("STRIPE_SECRET_KEY", strip_quotes=True),
        stripe_webhook_secret=env_str("STRIPE_WEBHOOK_SECRET", strip_quotes=True),
        pmdc_lookup_enabled=env_bool("PMDC_LOOKUP_ENABLED", True),
        show_demo_doctors=env_bool("SHOW_DEMO_DOCTORS", Settings.show_demo_doctors),
        pmdc_lookup_url=env_str("PMDC_LOOKUP_URL", Settings.pmdc_lookup_url),
        resend_api_key=env_str("RESEND_API_KEY", strip_quotes=True),
        email_from=env_str("EMAIL_FROM", Settings.email_from),
        email_reply_to=env_str("EMAIL_REPLY_TO"),
        push_enabled=env_bool("PUSH_ENABLED", False),
        medgemma_enabled=env_bool("MEDGEMMA_ENABLED", False),
        geocoder_enabled=env_bool("GEOCODER_ENABLED", True),
        geocoder_url=env_str("GEOCODER_URL", Settings.geocoder_url),
        geocoder_user_agent=env_str("GEOCODER_USER_AGENT", Settings.geocoder_user_agent),
        medgemma_url=env_str("MEDGEMMA_URL", Settings.medgemma_url),
        expo_access_token=env_str("EXPO_ACCESS_TOKEN", strip_quotes=True),
        app_timezone=env_str("APP_TIMEZONE", Settings.app_timezone),
    )


def _without_paid_services(loaded: Settings) -> Settings:
    if not loaded.paid_services_disabled:
        return loaded
    return replace(
        loaded,
        ai_api_key="",
        stripe_secret_key="",
        pmdc_lookup_enabled=False,
        resend_api_key="",
        push_enabled=False,
    )


settings = _without_paid_services(load_settings())
