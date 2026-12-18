"""Degree and branch names match by standard identifier, not raw text (data handling issue, Dec 2026)."""
import pytest
from fastapi import HTTPException

from app.services.academic_names import (
    branch_from_degree, branch_key, degree_key, standard_branch, standard_degree,
)
from app.services.campus_drives import clean_criteria
from app.services.eligibility import ELIGIBLE, INELIGIBLE, NEEDS_REVIEW, evaluate
from app.services.placement_profile import _same_value, clean_step


@pytest.mark.parametrize("text", ["B.Tech", "BTech", "b TECH", "Bachelor of Technology", "B. Tech.", "btech",
                                  "B.Tech in Computer Science", "B.Tech (CSE)"])
def test_btech_spellings(text):
    assert degree_key(text) == "BTECH"


@pytest.mark.parametrize("text,key", [
    ("Computer Science", "CSE"), ("CSE", "CSE"), ("Computer Science and Engineering", "CSE"),
    ("Computer Science & Engg.", "CSE"), ("Information Technology", "IT"), ("IT", "IT"),
    ("Electronics and Communication Engineering", "ECE"), ("ECE", "ECE"),
    ("Mechanical Engineering", "MECH"), ("MECH", "MECH"), ("CSE (AI & ML)", "CSE-AIML"),
])
def test_branch_spellings(text, key):
    assert branch_key(text) == key


def test_unknown_names_still_ignore_case_spaces_and_dots():
    assert branch_key("Agri  Engineering.") == branch_key("agri engineering")
    assert degree_key("") is None and branch_key(None) is None


def test_bachelor_of_engineering_is_not_btech():
    assert degree_key("B.E.") != degree_key("B.Tech")


def test_degree_with_branch_inside():
    assert standard_branch(branch_from_degree("B.Tech in Computer Science")) == "CSE"
    assert branch_from_degree("Bachelor of Technology") is None
    assert standard_degree("b TECH") == "B.Tech" and standard_branch("computer science") == "CSE"
    assert standard_branch("Agri Engineering") == "Agri Engineering"


VERIFIED = {f: "verified" for f in ("degree", "branch", "graduation_year", "cgpa", "cgpa_scale")}


def test_screenshot_case_is_eligible():
    """Profile B.Tech in Computer Science / Computer Science vs drive b TECH / CSE was a mismatch."""
    criteria = {"degrees": ["b TECH"], "branches": ["CSE"], "batches": [2027]}
    profile = {"degree": "B.Tech in Computer Science", "branch": "Computer Science", "graduation_year": 2027,
               "verification": VERIFIED}
    assert evaluate(criteria, profile) == {"result": ELIGIBLE, "reasons": []}


def test_other_branch_still_fails():
    criteria = {"degrees": ["B.Tech"], "branches": ["CSE", "IT"]}
    profile = {"degree": "BTech", "branch": "Mechanical Engineering", "verification": VERIFIED}
    out = evaluate(criteria, profile)
    assert out["result"] == INELIGIBLE
    assert out["reasons"] == ["Branch Mechanical Engineering is not in CSE, IT"]


def test_cgpa_on_another_scale_goes_to_the_college():
    criteria = {"min_cgpa": 7.0, "cgpa_scale": "10"}
    profile = {"cgpa": 3.8, "cgpa_scale": "4", "verification": VERIFIED}
    out = evaluate(criteria, profile)
    assert out["result"] == NEEDS_REVIEW
    assert "the college must check it" in out["reasons"][0]


def test_percentage_cgpa_is_accepted_and_compared_on_its_own_scale():
    criteria = clean_criteria({"min_cgpa": 70, "cgpa_scale": "percent"})
    assert criteria["cgpa_scale"] == "percent"
    assert evaluate(criteria, {"cgpa": 72, "cgpa_scale": "percent", "verification": VERIFIED})["result"] == ELIGIBLE
    assert clean_step(3, {"cgpa": 72, "cgpa_scale": "percent"})["cgpa_scale"] == "percent"


def test_drive_criteria_are_stored_standard_without_repeats():
    out = clean_criteria({"degrees": ["b TECH", "BTech", "MCA"], "branches": ["Computer Science", "CSE", "it"]})
    assert out["degrees"] == ["B.Tech", "MCA"]
    assert out["branches"] == ["CSE", "IT"]


def test_profile_splits_degree_and_branch():
    out = clean_step(2, {"degree": "B.Tech in Computer Science", "branch": None})
    assert out["degree"] == "B.Tech" and out["branch"] == "CSE"
    out = clean_step(2, {"degree": "Bachelor of Technology in CSE", "branch": "Information Technology"})
    assert out["degree"] == "B.Tech" and out["branch"] == "IT"


def test_same_name_written_differently_is_not_a_change():
    assert _same_value("branch", "CSE", "Computer Science")
    assert _same_value("degree", "B.Tech", "B.Tech in Computer Science")
    assert not _same_value("branch", "IT", "Computer Science")
    assert not _same_value("cgpa", 8.0, 8.1)


def test_bad_scale_still_rejected():
    with pytest.raises(HTTPException):
        clean_step(3, {"cgpa": 8, "cgpa_scale": "7"})
