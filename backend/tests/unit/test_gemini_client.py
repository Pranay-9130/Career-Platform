"""Failure handling of the shared Gemini client, against a fake Gemini server."""
import asyncio
import json
import logging

import httpx
import pytest

from app.services import ats_analyzer
from app.services.gemini_client import (
    GeminiClient,
    GeminiUnavailable,
    reset_gemini_client,
    split_keys,
    split_models,
    text_contents,
)

PROMPT = text_contents("hello")


def ok(text="hi", model="m1", thought=None):
    parts = [{"text": thought, "thought": True}] if thought else []
    parts.append({"text": text})
    body = {"candidates": [{"content": {"parts": parts}, "finishReason": "STOP"}], "modelVersion": model}
    return httpx.Response(200, json=body)


def err(code, status="", reason="", retry=None):
    details = []
    if reason:
        details.append({"reason": reason})
    if retry:
        details.append({"retryDelay": retry})
    return httpx.Response(code, json={"error": {"code": code, "status": status, "details": details}})


class FakeGemini:
    """Routes by (model, key) to a list of responses; records every call."""

    def __init__(self, routes):
        self.routes = routes
        self.calls = []

    def __call__(self, request: httpx.Request):
        model = request.url.path.rsplit("/", 1)[-1].split(":")[0]
        key = request.headers["x-goog-api-key"]
        self.calls.append((model, key))
        handler = self.routes.get((model, key)) or self.routes.get((model, "*"))
        if handler is None:
            return err(500, "INTERNAL")
        if isinstance(handler, Exception):
            raise handler
        if callable(handler):
            return handler(request)
        return handler


def client(routes, keys=("k1", "k2", "k3"), models=("m1", "m2"), **kw):
    fake = FakeGemini(routes)
    gc = GeminiClient(list(keys), list(models), transport=httpx.MockTransport(fake), **kw)
    return gc, fake


@pytest.mark.asyncio
async def test_rate_limited_key_cools_down_and_next_key_answers():
    gc, fake = client({("m1", "k1"): err(429, "RESOURCE_EXHAUSTED", retry="40s"), ("m1", "k2"): ok("from k2")})
    result = await gc.generate(contents=PROMPT, cache=False)
    assert result.text == "from k2"
    assert fake.calls == [("m1", "k1"), ("m1", "k2")]
    k1 = gc.status()["keys"][0]
    assert not k1["ready"] and 35 <= k1["cooldown_seconds"] <= 40


@pytest.mark.asyncio
async def test_cooled_key_is_skipped_on_the_next_call():
    gc, fake = client({("m1", "k1"): err(429, "RESOURCE_EXHAUSTED"), ("m1", "*"): ok()})
    await gc.generate(contents=PROMPT, cache=False)
    fake.calls.clear()
    await gc.generate(contents=text_contents("second"), cache=False)
    assert ("m1", "k1") not in fake.calls


@pytest.mark.asyncio
async def test_invalid_key_is_benched():
    gc, fake = client({("m1", "k1"): err(400, "INVALID_ARGUMENT", reason="API_KEY_INVALID"), ("m1", "k2"): ok()})
    await gc.generate(contents=PROMPT, cache=False)
    k1 = gc.status()["keys"][0]
    assert not k1["ready"] and k1["cooldown_seconds"] > 3000


@pytest.mark.asyncio
async def test_overloaded_model_falls_back_to_next_model():
    gc, fake = client({("m1", "*"): err(503, "UNAVAILABLE"), ("m2", "*"): ok("from m2", model="m2")})
    result = await gc.generate(contents=PROMPT, cache=False)
    assert result.text == "from m2" and result.model == "m2"
    assert [c[0] for c in fake.calls] == ["m1", "m2"]


@pytest.mark.asyncio
async def test_timeout_falls_back_to_next_model():
    gc, _ = client({("m1", "*"): httpx.ReadTimeout("slow"), ("m2", "*"): ok("m2 ok")})
    assert (await gc.generate(contents=PROMPT, cache=False)).text == "m2 ok"


@pytest.mark.asyncio
async def test_breaker_opens_after_repeated_model_failures():
    gc, fake = client({("m1", "*"): err(503, "UNAVAILABLE"), ("m2", "*"): ok()})
    for i in range(3):
        await gc.generate(contents=text_contents(f"q{i}"), cache=False)
    fake.calls.clear()
    await gc.generate(contents=text_contents("after"), cache=False)
    assert [c[0] for c in fake.calls] == ["m2"]
    assert gc.status()["models"][0]["ready"] is False


@pytest.mark.asyncio
async def test_missing_model_is_skipped():
    gc, fake = client({("m1", "*"): err(404, "NOT_FOUND"), ("m2", "*"): ok()})
    await gc.generate(contents=PROMPT, cache=False)
    fake.calls.clear()
    await gc.generate(contents=text_contents("again"), cache=False)
    assert [c[0] for c in fake.calls] == ["m2"]


@pytest.mark.asyncio
async def test_invalid_json_tries_next_model():
    gc, _ = client({("m1", "*"): ok("not json"), ("m2", "*"): ok('{"score": 7}')})
    result = await gc.generate(contents=PROMPT, json_mode=True, cache=False)
    assert result.data == {"score": 7}


@pytest.mark.asyncio
async def test_thought_parts_are_not_returned():
    gc, _ = client({("m1", "*"): ok('{"a": 1}', thought="reasoning text")})
    result = await gc.generate(contents=PROMPT, json_mode=True, cache=False)
    assert result.text == '{"a": 1}' and result.data == {"a": 1}


@pytest.mark.asyncio
async def test_bad_request_is_not_retried():
    gc, fake = client({("m1", "*"): err(400, "INVALID_ARGUMENT")})
    with pytest.raises(GeminiUnavailable):
        await gc.generate(contents=PROMPT, cache=False)
    assert len(fake.calls) == 1


@pytest.mark.asyncio
async def test_everything_down_raises_unavailable():
    gc, _ = client({("m1", "*"): err(503, "UNAVAILABLE"), ("m2", "*"): err(503, "UNAVAILABLE")})
    with pytest.raises(GeminiUnavailable):
        await gc.generate(contents=PROMPT, cache=False)


@pytest.mark.asyncio
async def test_all_keys_rate_limited_raises_unavailable():
    gc, fake = client({("m1", "*"): err(429, "RESOURCE_EXHAUSTED"), ("m2", "*"): err(429, "RESOURCE_EXHAUSTED")})
    with pytest.raises(GeminiUnavailable):
        await gc.generate(contents=PROMPT, cache=False)
    assert len(fake.calls) == 3  # each key tried once, then nothing is ready
    assert gc.status()["keys_ready"] == 0


@pytest.mark.asyncio
async def test_cache_answers_repeat_calls_without_network():
    gc, fake = client({("m1", "*"): ok("cached")})
    first = await gc.generate(contents=PROMPT)
    second = await gc.generate(contents=PROMPT)
    assert len(fake.calls) == 1
    assert second.cached and second.text == first.text


@pytest.mark.asyncio
async def test_identical_concurrent_calls_share_one_request():
    async def slow(request):
        await asyncio.sleep(0.05)
        return ok("shared")

    class SlowTransport(httpx.AsyncBaseTransport):
        def __init__(self):
            self.count = 0

        async def handle_async_request(self, request):
            self.count += 1
            return await slow(request)

    transport = SlowTransport()
    gc = GeminiClient(["k1"], ["m1"], transport=transport)
    results = await asyncio.gather(*(gc.generate(contents=PROMPT, cache=False) for _ in range(5)))
    assert transport.count == 1
    assert {r.text for r in results} == {"shared"}


@pytest.mark.asyncio
async def test_full_queue_rejects_quickly():
    class HangingTransport(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            await asyncio.sleep(2)
            return ok()

    gc = GeminiClient(["k1"], ["m1"], transport=HangingTransport(), max_concurrency=1, queue_timeout=0.1)
    busy = asyncio.create_task(gc.generate(contents=text_contents("a"), cache=False, budget=3))
    await asyncio.sleep(0.02)
    with pytest.raises(GeminiUnavailable, match="queue"):
        await gc.generate(contents=text_contents("b"), cache=False, budget=3)
    busy.cancel()


@pytest.mark.asyncio
async def test_keys_never_appear_in_status_or_logs(caplog):
    secret = "AQ.SECRET-KEY-VALUE"
    gc, _ = client({("m1", secret): err(429, "RESOURCE_EXHAUSTED"), ("m1", "*"): ok()}, keys=(secret, "k2"))
    with caplog.at_level(logging.INFO):
        await gc.generate(contents=PROMPT, cache=False)
    assert secret not in json.dumps(gc.status())
    assert secret not in caplog.text


def test_split_keys_and_models():
    assert split_keys("a, b", "b\nc;d", "") == ["a", "b", "c", "d"]
    assert split_models("m1", "m2, m1 ,m3") == ["m1", "m2", "m3"]


@pytest.mark.asyncio
async def test_ats_falls_back_to_rules_when_gemini_is_down():
    gc, _ = client({("m1", "*"): err(503, "UNAVAILABLE"), ("m2", "*"): err(503, "UNAVAILABLE")})
    reset_gemini_client(gc)
    try:
        result = await ats_analyzer.analyze_ats("Python developer with FastAPI", "Need Python and Docker")
    finally:
        reset_gemini_client(None)
    assert "overall_score" in result
    assert result["analyzed_with"] == "rule-based-nlp-engine"


@pytest.mark.asyncio
async def test_ai_status_is_admin_only_and_hides_keys():
    from httpx import ASGITransport, AsyncClient
    from app.main import app
    from app.core.security import create_access_token
    from app.api.dependencies import auth as auth_deps
    from app.models.user import UserRole

    secret = "AQ.SECRET-FOR-STATUS"
    reset_gemini_client(GeminiClient([secret], ["m1"]))

    class FakeUser:
        def __init__(self, role):
            self.role = role
            self.is_active = True

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
            assert (await http.get("/api/admin/ai-status")).status_code == 401
            app.dependency_overrides[auth_deps.get_current_active_user] = lambda: FakeUser(UserRole.STUDENT)
            assert (await http.get("/api/admin/ai-status")).status_code == 403
            app.dependency_overrides[auth_deps.get_current_active_user] = lambda: FakeUser(UserRole.ADMIN)
            resp = await http.get("/api/admin/ai-status")
            assert resp.status_code == 200
            assert resp.json()["keys"][0]["key"] == "#1"
            assert secret not in resp.text
    finally:
        app.dependency_overrides.clear()
        reset_gemini_client(None)


@pytest.mark.asyncio
async def test_ats_uses_gemini_answer_when_available():
    answer = json.dumps({"overall_score": 91, "verdict": "High Match"})
    gc, _ = client({("m1", "*"): ok(answer, model="gemini-test")})
    reset_gemini_client(gc)
    try:
        result = await ats_analyzer.analyze_ats("resume", "job")
    finally:
        reset_gemini_client(None)
    assert result["overall_score"] == 91 and result["analyzed_with"] == "gemini-test"
