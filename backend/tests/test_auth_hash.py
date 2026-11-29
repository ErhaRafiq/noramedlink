from auth import hash_password, verify_password


def test_a_good_password_verifies_and_a_wrong_one_does_not():
    stored = hash_password("correct horse")
    assert verify_password("correct horse", stored) is True
    assert verify_password("wrong", stored) is False


def test_an_account_with_no_usable_password_just_says_wrong_password():
    """A demo account stores a value that is not a hash; signing in to it must be a plain refusal, never a crash."""
    assert verify_password("anything", "demo-unusable-0123456789abcdef") is False
