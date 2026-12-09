"""Real clinics and doctors near the patient, for the home-visit screen (separate from registered doctors).

These are public Google Maps listings, unverified and not on Nora. They live in their own table with no link to any
account, so they can never be matched or offered a request, and they never carry a PMDC badge: the home-visit
matching code (services/home_visits) must not import this package (tests/test_clinic_directory.py checks it).
The patient is only shown their details and told to call them directly.
"""

SOURCE = "Google Maps listing (unverified)"
