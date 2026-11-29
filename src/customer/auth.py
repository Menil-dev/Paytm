"""
auth.py -- mobile + password auth for the borrower portal.

Deliberately simple (the brief: "mobile number and password for now"):
scrypt password hashing and a stateless HMAC-signed bearer token. There is
no OTP, so mobile ownership is NOT verified -- anyone can register any
number. Fine for a demo, not for production; a real deployment would add
OTP verification, rate limiting / lockout, and a managed session store.
Set CUSTOMER_AUTH_SECRET in the environment for anything beyond local use.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time

_SECRET = os.environ.get("CUSTOMER_AUTH_SECRET", "dev-only-secret-change-me").encode()
TOKEN_TTL_SECONDS = 7 * 24 * 3600


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt_b64, digest_b64 = stored.split("$")
        salt, expected = base64.b64decode(salt_b64), base64.b64decode(digest_b64)
    except ValueError:
        return False
    actual = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)
    return hmac.compare_digest(actual, expected)


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def issue_token(customer_id: str) -> str:
    payload = _b64(json.dumps({"sub": customer_id, "exp": int(time.time()) + TOKEN_TTL_SECONDS}).encode())
    sig = _b64(hmac.new(_SECRET, payload.encode(), hashlib.sha256).digest())
    return f"{payload}.{sig}"


def read_token(token: str) -> str | None:
    """customer id if the token is genuine and unexpired, else None."""
    try:
        payload, sig = token.split(".")
        expected = _b64(hmac.new(_SECRET, payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return data["sub"] if data["exp"] > time.time() else None
    except Exception:  # noqa: BLE001 -- any malformed token is simply "not authenticated"
        return None
