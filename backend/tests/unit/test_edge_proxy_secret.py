"""A5: forwarded IPs are trusted only from the Vercel proxy once EDGE_PROXY_SECRET is set."""
from starlette.requests import Request

from app.core.config import settings
from app.core.rate_limiter import client_ip

CHAIN = "1.1.1.1, 203.0.113.7, 76.76.21.21"  # forged, what Vercel saw, what Render saw


def _request(xff, proxy_header=None):
    headers = [(b"x-forwarded-for", xff.encode())]
    if proxy_header is not None:
        headers.append((b"x-aspirepath-proxy", proxy_header.encode()))
    return Request({"type": "http", "headers": headers, "client": ("10.0.0.9", 1234)})


def test_unset_secret_keeps_old_behaviour(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 2)
    monkeypatch.setattr(settings, "EDGE_PROXY_SECRET", "")
    assert client_ip(_request(CHAIN)) == "203.0.113.7"


def test_matching_secret_uses_the_proxy_chain(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 2)
    monkeypatch.setattr(settings, "EDGE_PROXY_SECRET", "s" * 40)
    assert client_ip(_request(CHAIN, "s" * 40)) == "203.0.113.7"


def test_missing_or_wrong_secret_uses_the_last_hop(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 2)
    monkeypatch.setattr(settings, "EDGE_PROXY_SECRET", "s" * 40)
    # A direct call to Render: the caller forges two entries, Render appends the real address.
    direct = "9.9.9.9, 8.8.8.8, 198.51.100.4"
    assert client_ip(_request(direct)) == "198.51.100.4"
    assert client_ip(_request(direct, "wrong")) == "198.51.100.4"
    assert client_ip(_request("198.51.100.4", "wrong")) == "198.51.100.4"
