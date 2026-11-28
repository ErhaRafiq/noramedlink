"""Made-up names and fake contact details for the demo dataset. Every name is built from common given names and
family names, so it can coincide with a real person by chance; that is why every demo name starts with "[DEMO]",
every email ends @demo.noramedlink.test and every phone number is of the form 0300-000xxxx."""

from __future__ import annotations

import random

DOMAIN = "demo.noramedlink.test"
NAME_PREFIX = "[DEMO] "

MALE = (
    "Ahmed",
    "Ali",
    "Bilal",
    "Danish",
    "Faisal",
    "Farhan",
    "Fahad",
    "Hamza",
    "Hassan",
    "Haris",
    "Imran",
    "Irfan",
    "Junaid",
    "Kamran",
    "Kashif",
    "Khalid",
    "Mansoor",
    "Naveed",
    "Nadeem",
    "Omar",
    "Qasim",
    "Rashid",
    "Rizwan",
    "Saad",
    "Sajid",
    "Salman",
    "Shahid",
    "Shoaib",
    "Tariq",
    "Umar",
    "Usman",
    "Waqar",
    "Waseem",
    "Yasir",
    "Zahid",
    "Zeeshan",
    "Adeel",
    "Asad",
    "Atif",
    "Babar",
    "Fawad",
    "Ghulam",
    "Hashim",
    "Ibrahim",
    "Jawad",
    "Mubashir",
    "Noman",
    "Raza",
    "Sohail",
    "Talha",
)
FEMALE = (
    "Aisha",
    "Amina",
    "Ayesha",
    "Bushra",
    "Fatima",
    "Farah",
    "Fiza",
    "Hina",
    "Huma",
    "Iqra",
    "Maryam",
    "Mehwish",
    "Nadia",
    "Nargis",
    "Nida",
    "Noor",
    "Rabia",
    "Rubina",
    "Saima",
    "Sana",
    "Sara",
    "Sidra",
    "Sobia",
    "Tahira",
    "Uzma",
    "Zainab",
    "Zara",
    "Zoya",
    "Amna",
    "Anum",
    "Areeba",
    "Asma",
    "Dua",
    "Eman",
    "Hafsa",
    "Hira",
    "Kiran",
    "Laiba",
    "Madiha",
    "Mahnoor",
    "Mariam",
    "Mishal",
    "Nimra",
    "Palwasha",
    "Qurat",
    "Rida",
    "Saba",
    "Samina",
    "Shazia",
    "Tooba",
)
FAMILY = (
    "Abbasi",
    "Afridi",
    "Ahmad",
    "Akhtar",
    "Ali",
    "Anwar",
    "Awan",
    "Aziz",
    "Baig",
    "Bhatti",
    "Butt",
    "Chaudhry",
    "Cheema",
    "Dar",
    "Farooqi",
    "Gill",
    "Hashmi",
    "Hussain",
    "Iqbal",
    "Javed",
    "Jamil",
    "Kakar",
    "Khan",
    "Lodhi",
    "Malik",
    "Mehmood",
    "Mirza",
    "Mughal",
    "Niazi",
    "Qureshi",
    "Rafiq",
    "Rana",
    "Rehman",
    "Saeed",
    "Shah",
    "Shaikh",
    "Siddiqui",
    "Sheikh",
    "Sial",
    "Tahir",
    "Yousuf",
    "Zafar",
    "Zaidi",
    "Baloch",
    "Bangash",
    "Durrani",
    "Gillani",
    "Memon",
    "Soomro",
    "Talpur",
    "Bukhari",
    "Kiani",
    "Raja",
    "Satti",
    "Warraich",
    "Rajput",
    "Chishti",
    "Naqvi",
    "Orakzai",
    "Yusufzai",
    "Jatoi",
)


def unique_names(rng: random.Random, count: int, genders: list[str]) -> list[tuple[str, str]]:
    """`count` distinct (first, last) pairs, the gender of each given in `genders` ("male" or "female")."""
    seen: set[tuple[str, str]] = set()
    out: list[tuple[str, str]] = []
    for gender in genders[:count]:
        pool = MALE if gender == "male" else FEMALE
        while True:
            pair = (rng.choice(pool), rng.choice(FAMILY))
            if pair not in seen:
                seen.add(pair)
                out.append(pair)
                break
    return out


def doctor_email(index: int) -> str:
    return f"doctor-{index:04d}@{DOMAIN}"


def patient_email(index: int) -> str:
    return f"patient-{index:04d}@{DOMAIN}"


ADMIN_EMAIL = f"admin@{DOMAIN}"


def doctor_phone(index: int) -> str:
    return f"0300-0000{index:03d}"


def patient_phone(index: int) -> str:
    return f"0300-0001{index:03d}"


ADMIN_PHONE = "0300-0009999"


def patient_cnic(index: int) -> str:
    return f"00000-{index:07d}-0"


def is_demo_email(email: str | None) -> bool:
    return (email or "").lower().endswith("@" + DOMAIN)
