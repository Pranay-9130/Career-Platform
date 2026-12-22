"""Preparation hub: question bank quality, light queries, mocks, interviews and drive checklists."""
from collections import Counter

import pytest
from sqlalchemy import event, select

from app.models.preparation_practice import PreparationAttempt
from app.services.career_discovery_service import QUESTION_BANK, build_assessment, interest_domains, shuffled
from app.services.interview_practice import INTERVIEW_TYPES, QUESTIONS_BY_MINUTES, drive_checklist, opening_prompts, static_follow_up
from app.services.practice_bank import APTITUDE_SECTIONS, section_of
from app.services.skill_intelligence import listed_roles
from tests.unit.test_career_discovery_routes import client, db_session  # noqa: F401  shared fixtures

BASE = "/api/placement-preparation/practice"


def test_bank_is_complete_and_unique():
    assert len({q["id"] for q in QUESTION_BANK}) == len(QUESTION_BANK)
    for q in QUESTION_BANK:
        assert [o["id"] for o in q["options"]] == list("ABCD"), q["id"]
        assert len({o["text"] for o in q["options"]}) == 4, q["id"]
        assert q["correct_option"] in "ABCD" and q["explanation"]
    sections = Counter(section_of(q["domain"], q["concept"]) for q in QUESTION_BANK if q["domain"] == "Aptitude")
    assert set(sections) == set(APTITUDE_SECTIONS)
    assert min(sections.values()) >= 10
    assert min(Counter(q["domain"] for q in QUESTION_BANK).values()) >= 9


def test_shuffling_keeps_the_right_answer_and_spreads_the_letters():
    letters = Counter()
    for q in QUESTION_BANK:
        text = next(o["text"] for o in q["options"] if o["id"] == q["correct_option"])
        copy = shuffled(q)
        assert next(o["text"] for o in copy["options"] if o["id"] == copy["correct_option"]) == text
        letters[copy["correct_option"]] += 1
    assert set(letters) == set("ABCD")
    assert build_assessment(["Data Analysis"], "seed") == build_assessment(["Data Analysis"], "seed")


@pytest.mark.parametrize("interest,domain", [
    ("JavaScript", "Frontend Development"), ("HTML & CSS", "Frontend Development"),
    ("Java Development", "Java Development"), ("Machine Learning", "Data Science & AI")])
def test_interests_match_whole_words(interest, domain):
    assert interest_domains(interest) == {domain}


def test_unrelated_interests_do_not_match_ai():
    assert interest_domains("Email marketing") == set()


@pytest.mark.parametrize("kind", INTERVIEW_TYPES)
@pytest.mark.parametrize("minutes", QUESTIONS_BY_MINUTES)
@pytest.mark.parametrize("skills", [[], ["SQL"], ["SQL", "Python", "Excel", "Git"]])
def test_interview_length_follows_the_duration(kind, minutes, skills):
    prompts = opening_prompts(kind, "Data Analyst", skills, "intermediate", minutes)
    questions = [p["question"] for p in prompts]
    assert len(questions) == QUESTIONS_BY_MINUTES[minutes] == len(set(questions))
    assert all("{" not in q and p["structure"] for q, p in zip(questions, prompts))


def test_follow_up_uses_the_answer():
    long = "I cleaned the sales data and used SQL to join two tables so that the weekly report matched the finance numbers and nobody had to fix it by hand again."
    assert "SQL" in static_follow_up(long, ["Python", "SQL"])
    assert "short" in static_follow_up("I did it.", ["SQL"])


def test_drive_checklist_reads_the_posting_then_falls_back_to_the_role():
    tracks = dict(listed_roles())
    drive = {"company_name": "Acme", "title": "Data Analyst Trainee", "description": "Online test, then a technical interview. SQL needed. Go to the portal."}
    items = drive_checklist(drive, tracks, "Java Developer")
    assert any("SQL" in i for i in items) and any("Acme" in i for i in items)
    assert not any("Revise Go " in i for i in items)
    plain = drive_checklist({"company_name": "Acme", "title": "Trainee", "description": ""}, tracks, "Java Developer")
    assert any("Java" in i for i in plain)


async def pick_role(client, role="Data Analyst"):
    assert (await client.put(f"{BASE}/role", json={"role": role})).status_code == 200


@pytest.mark.asyncio
async def test_topic_practice_and_configured_mock(client):  # noqa: F811
    await pick_role(client)
    topics = (await client.get(f"{BASE}/plan")).json()["topics"]
    assert {t["name"] for t in topics["Aptitude"]} == set(APTITUDE_SECTIONS)
    logic = (await client.post(f"{BASE}/attempts", json={"mode": "aptitude", "topic": "Logical reasoning"})).json()
    assert all(section_of("Aptitude", q["concept"]) == "Logical reasoning" for q in logic["questions"])
    verbal = (await client.post(f"{BASE}/attempts", json={"mode": "aptitude", "topic": "Verbal ability"})).json()
    assert verbal["id"] != logic["id"]
    again = (await client.post(f"{BASE}/attempts", json={"mode": "aptitude", "topic": "Logical reasoning"})).json()
    assert again["id"] == logic["id"]
    mock = (await client.post(f"{BASE}/attempts", json={"mode": "mock", "questions": 20, "minutes": 30, "domains": ["Aptitude"]})).json()
    assert len(mock["questions"]) == 20 and {q["domain"] for q in mock["questions"]} == {"Aptitude"}
    assert "correct_option" not in str(mock["questions"])
    assert (await client.post(f"{BASE}/attempts", json={"mode": "practice", "domain": "Cybersecurity"})).status_code == 422


@pytest.mark.asyncio
async def test_plan_never_loads_question_text_and_reads_old_results(client, db_session):  # noqa: F811
    await pick_role(client)
    attempt = (await client.post(f"{BASE}/attempts", json={"mode": "aptitude"})).json()
    for q in attempt["questions"]:
        await client.post(f"{BASE}/attempts/{attempt['id']}/answer", json={"item_id": q["id"], "answer": "A"})
    await client.post(f"{BASE}/attempts/{attempt['id']}/submit")
    seen = []
    engine = db_session.bind.sync_engine

    def log(conn, cursor, statement, params, context, many):
        seen.append(statement)

    event.listen(engine, "before_cursor_execute", log)
    fresh = (await client.get(f"{BASE}/plan")).json()
    event.remove(engine, "before_cursor_execute", log)
    assert not any("preparation_attempts.items" in s for s in seen)
    assert fresh["readiness"]["aptitude"]["items"] == 5
    assert fresh["history"][0]["accuracy"] is not None
    # An attempt graded before evidence was stored still counts.
    row = (await db_session.execute(select(PreparationAttempt))).scalar_one()
    row.result = {k: v for k, v in row.result.items() if k != "evidence"}
    await db_session.commit()
    assert (await client.get(f"{BASE}/plan")).json()["readiness"] == fresh["readiness"]


@pytest.mark.asyncio
async def test_interview_follow_up_is_added_once(client):  # noqa: F811
    await pick_role(client)
    talk = (await client.post(f"{BASE}/interviews", json={"interview_type": "group_discussion", "level": "advanced", "minutes": 20})).json()
    assert len(talk["prompts"]) == 5 and talk["minutes"] == 20 and talk["level"] == "advanced"
    path = f"{BASE}/interviews/{talk['id']}"
    assert len((await client.post(f"{path}/follow-up", json={"index": 0})).json()["prompts"]) == 5  # skipped: nothing to follow
    await client.post(f"{path}/response", json={"index": 0, "response": "I agree, because it is fair."})
    for _ in range(2):
        after = (await client.post(f"{path}/follow-up", json={"index": 0})).json()
    assert len(after["prompts"]) == 6 and after["prompts"][5]["follow_up_to"] == 0
    listed = (await client.get(f"{BASE}/interviews")).json()
    assert "prompts" not in listed[0]
    assert (await client.get(path)).json()["responses"]["0"].startswith("I agree")
