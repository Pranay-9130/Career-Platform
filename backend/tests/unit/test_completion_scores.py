"""Profile and resume completion percentages shown on the student dashboard."""
from types import SimpleNamespace

import pytest

from app.api.routes.users import calculate_profile_completion, calculate_resume_completion


def _user(**kw):
    base = {"full_name": "Asha Rao", "headline": None, "avatar_url": None}
    return SimpleNamespace(**{**base, **kw})


def _profile(**kw):
    base = {
        "headline": None,
        "bio": None,
        "university": None,
        "degree": None,
        "graduation_year": None,
        "skills": [],
        "github_url": None,
        "linkedin_url": None,
        "portfolio_url": None,
        "avatar_url": None,
    }
    return SimpleNamespace(**{**base, **kw})


def _resume(**kw):
    base = {
        "personal_info": {},
        "summary": None,
        "education": [],
        "experience": [],
        "projects": [],
        "skills": [],
    }
    return SimpleNamespace(**{**base, **kw})


def test_name_only_profile_scores_fifteen():
    assert calculate_profile_completion(_user(), _profile()) == 15


def test_complete_profile_scores_one_hundred():
    profile = _profile(
        headline="Backend intern",
        bio="I build APIs and data pipelines in Python.",
        university="IIT Madras",
        graduation_year=2027,
        skills=["Python", "SQL", "Docker"],
        github_url="https://github.com/asha-rao",
        avatar_url="https://cdn.example.com/a.png",
    )
    assert calculate_profile_completion(_user(), profile) == 100


@pytest.mark.parametrize(
    "bio, points",
    [(None, 0), ("   ", 0), ("Short bio", 5), ("A bio that is long enough to count fully.", 15)],
)
def test_bio_gets_partial_credit_when_short(bio, points):
    assert calculate_profile_completion(_user(full_name=""), _profile(bio=bio)) == points


@pytest.mark.parametrize("skills, points", [([], 0), (["Python"], 5), (["Python", "SQL", "Git"], 15)])
def test_skills_need_three_for_full_credit(skills, points):
    assert calculate_profile_completion(_user(full_name=""), _profile(skills=skills)) == points


def test_headline_and_avatar_count_from_the_user_record_too():
    score = calculate_profile_completion(
        _user(full_name="", headline="Data intern", avatar_url="https://cdn.example.com/a.png"), _profile()
    )
    assert score == 20


def test_portfolio_link_counts_even_without_social_links():
    score = calculate_profile_completion(_user(full_name=""), _profile(portfolio_url="https://asha.dev"))
    assert score == 10


def test_no_resume_scores_zero():
    assert calculate_resume_completion(None) == 0


def test_complete_resume_scores_one_hundred():
    resume = _resume(
        personal_info={"full_name": "Asha Rao", "email": "asha@example.com", "phone": "+91 90000 00000"},
        summary="Backend developer focused on APIs and data.",
        education=[{"institution": "IIT Madras"}],
        experience=[{"role": "Intern", "company": "Acme"}],
        projects=[{"name": "Task Queue"}],
        skills=["Python", "SQL", "Docker"],
    )
    assert calculate_resume_completion(resume) == 100


def test_resume_sections_without_key_fields_do_not_count():
    resume = _resume(
        personal_info={"full_name": "Asha Rao"},
        education=[{"degree": "BTech"}],
        experience=[{"bullets": ["Did things"]}],
        projects=[{"tech_stack": "Go"}],
        skills=["Python"],
        summary="Short",
    )
    assert calculate_resume_completion(resume) == 10


def test_resume_tolerates_malformed_sections():
    resume = _resume(education="not a list", experience=[None, "x"], projects={"name": "Queue"}, skills="Python")
    assert calculate_resume_completion(resume) == 0
