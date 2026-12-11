import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.database import Base
from app.models.skill_intelligence import StudentSkill, StudentTargetRole
from app.services import skill_intelligence as si
from app.services.gemini_client import GeminiResult

DASHES = ("–", "—")


@pytest_asyncio.fixture(scope="function")
async def db_session():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()
    si._mentor_context_cache.clear()


def test_clean_reply_drops_headings_dashes_and_odd_bullets():
    raw = "## Stage 4: Career Ready\nYou are close — keep going.\n• **SQL**: learn joins\n* **Git**: branches\n```\ncode\n```\nCoverage 0.0%"
    out = si.clean_mentor_reply(raw)
    assert "#" not in out and "```" not in out
    assert not any(d in out for d in DASHES)
    assert "**Stage 4: Career Ready**" in out
    assert "- **SQL**: learn joins" in out and "- **Git**: branches" in out
    assert "0%" in out and "0.0%" not in out


def test_clean_reply_cuts_long_answers_at_a_sentence():
    long_text = " ".join(["This is one sentence here."] * 80)
    out = si.clean_mentor_reply(long_text, max_words=40)
    assert len(out.split()) <= 40
    assert out.endswith(".")


def test_clean_followups_limits_length_dashes_and_repeats():
    out = si.clean_followups(
        ["Which skill first — SQL or Git?", "x" * 120, "Which skill first , SQL or Git?", ""],
        ["How do I start?", "What next?", "Third?"],
    )
    assert out[0] == "Which skill first, SQL or Git?"
    assert all(len(q) <= si.MENTOR_FOLLOWUP_MAX for q in out)
    assert len(out) == 3 and len({q.lower() for q in out}) == 3


@pytest.mark.asyncio
async def test_guide_reply_has_no_model_tag_and_clean_shape(db_session):
    user_id = uuid.uuid4()
    db_session.add(StudentTargetRole(user_id=user_id, target_role="Frontend Developer", experience_level="Beginner"))
    await db_session.commit()
    with patch.object(si, "get_gemini_client", return_value=MagicMock(configured=False)):
        data = await si.chat_with_ai_mentor(db_session, user_id, [{"role": "user", "content": "What should I focus on first?"}])
    assert data["source"] == "guide"
    assert "gemini" not in str(data).lower()
    assert "•" not in data["reply"]
    assert not any(d in data["reply"] for d in DASHES)
    assert data["reply"].count("\n- ") >= 2
    assert 1 <= len(data["suggested_followups"]) <= 3


@pytest.mark.asyncio
async def test_ai_reply_uses_system_instruction_and_hides_model(db_session):
    user_id = uuid.uuid4()
    client = MagicMock(configured=True)
    client.generate = AsyncMock(return_value=GeminiResult(
        "# Plan\nLearn **React** — it matters.\n- **Why:** jobs ask for it\n[FOLLOWUP]: What should I build first?",
        "gemini-3.5-flash-lite",
    ))
    with patch.object(si, "get_gemini_client", return_value=client):
        data = await si.chat_with_ai_mentor(db_session, user_id, [
            {"role": "user", "content": "hi"}, {"role": "assistant", "content": "a" * 900}, {"role": "user", "content": "Help"},
        ])
    kwargs = client.generate.call_args.kwargs
    assert "AspirePath career mentor" in kwargs["system_instruction"]
    assert kwargs["generation_config"]["maxOutputTokens"] <= 400
    assert all("SYSTEM INSTRUCTION" not in p["text"] for c in kwargs["contents"] for p in c["parts"])
    assert len(kwargs["contents"][1]["parts"][0]["text"]) <= 603
    assert data["source"] == "ai"
    assert "gemini" not in str(data).lower()
    assert data["suggested_followups"][0] == "What should I build first?"
    assert not any(d in data["reply"] for d in DASHES)


@pytest.mark.asyncio
async def test_context_is_cached_until_skills_change(db_session):
    user_id = uuid.uuid4()
    first = await si._mentor_context(db_session, user_id)
    assert first["confirmed_skills"] == []
    db_session.add(StudentSkill(user_id=user_id, skill_name="Python", normalized_name="python", is_confirmed=True, status="Completed"))
    await db_session.commit()
    assert (await si._mentor_context(db_session, user_id))["confirmed_skills"] == []
    si.forget_mentor_context(user_id)
    assert (await si._mentor_context(db_session, user_id))["confirmed_skills"] == ["Python"]


def test_skill_write_routes_refresh_mentor_context():
    from app.api.routes import skill_intelligence as routes

    wanted = {("PUT", "/skill-intelligence/target-role"), ("POST", "/skill-intelligence/skills"),
              ("PUT", "/skill-intelligence/skills/{skill_id}"), ("DELETE", "/skill-intelligence/skills/{skill_id}")}
    found = set()
    for route in routes.router.routes:
        deps = [d.dependency for d in getattr(route, "dependencies", [])]
        if routes._refresh_mentor_context in deps:
            for method in route.methods:
                found.add((method, route.path))
    assert wanted <= found


@pytest.mark.asyncio
async def test_gemini_client_sends_system_instruction_field():
    from app.services.gemini_client import GeminiClient, _SYSTEM_KEY

    captured = {}

    class FakeResp:
        status_code = 200
        headers = {}

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": "ok"}]}, "finishReason": "STOP"}]}

    class FakeHttp:
        async def post(self, url, json=None, headers=None, timeout=None):
            captured.update(json)
            return FakeResp()

    client = GeminiClient(["k"], ["m"])
    await client._attempt(FakeHttp(), "m", client._keys[0], [{"role": "user", "parts": [{"text": "q"}]}],
                          {"maxOutputTokens": 10, _SYSTEM_KEY: "be brief"}, False, 5.0)
    assert captured["systemInstruction"] == {"parts": [{"text": "be brief"}]}
    assert _SYSTEM_KEY not in captured["generationConfig"]
