"""A NUL character is refused with a 400 before it can reach the database (main.refuse_nul_characters)."""

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_nul_in_a_json_body_is_a_400_not_a_500():
    response = client.post(
        "/auth/login",
        content='{"email": "a@b.co", "password": "x\u0000y"}',
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 400
    assert "not allowed" in response.json()["detail"]


def test_nul_in_a_query_string_is_a_400():
    assert client.get("/appointments/doctors?query=%00").status_code == 400


def test_ordinary_text_with_unicode_is_not_affected():
    response = client.post("/auth/login", json={"email": "a@b.co", "password": "pässwörd 💊"})
    assert response.status_code != 400
