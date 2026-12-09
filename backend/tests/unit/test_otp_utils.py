import hashlib
import hmac

from app.core.config import settings
from app.utils.otp import generate_secure_otp, hash_otp, verify_otp_hash


def test_default_code_is_six_digits_without_leading_zero():
    for _ in range(200):
        code = generate_secure_otp()
        assert len(code) == 6
        assert code.isdigit()
        assert code[0] != "0"


def test_custom_length_codes_are_digits():
    code = generate_secure_otp(8)
    assert len(code) == 8
    assert code.isdigit()


def test_hash_is_hmac_keyed_with_the_jwt_secret():
    expected = hmac.new(settings.JWT_SECRET.encode(), b"123456", hashlib.sha256).hexdigest()
    assert hash_otp("123456") == expected
    assert hash_otp("123456") != hashlib.sha256(b"123456").hexdigest()


def test_verify_accepts_only_the_matching_code():
    stored = hash_otp("654321")
    assert verify_otp_hash("654321", stored)
    assert not verify_otp_hash("654320", stored)
    assert not verify_otp_hash("", stored)
