"""Eligibility engine table from ELIGIBILITY.md (P3)."""
from app.services.eligibility import ELIGIBLE, INELIGIBLE, NEEDS_REVIEW, evaluate

CRITERIA = {
    "batches": [2027], "branches": ["CSE", "IT"], "min_cgpa": 7.0, "cgpa_scale": "10",
    "min_tenth": 60, "tenth_scale": "percent", "min_twelfth": 60, "twelfth_scale": "percent",
    "max_active_backlogs": 0,
}
VERIFIED = {f: "verified" for f in (
    "graduation_year", "branch", "cgpa", "cgpa_scale", "tenth_score", "tenth_scale", "twelfth_route",
    "twelfth_score", "twelfth_scale", "diploma_score", "diploma_scale", "active_backlogs",
)}


def student(**changes):
    base = {
        "graduation_year": 2027, "branch": "CSE", "cgpa": 7.0, "cgpa_scale": "10", "tenth_score": 80,
        "tenth_scale": "percent", "twelfth_route": "12th", "twelfth_score": 75, "twelfth_scale": "percent",
        "active_backlogs": 0, "verification": dict(VERIFIED),
    }
    base.update(changes)
    return base


def test_boundary_cgpa_passes():
    assert evaluate(CRITERIA, student()) == {"result": ELIGIBLE, "reasons": []}


def test_cgpa_below_minimum():
    out = evaluate(CRITERIA, student(branch="IT", cgpa=6.9))
    assert out == {"result": INELIGIBLE, "reasons": ["CGPA 6.9 out of 10 is below 7 out of 10"]}


def test_active_backlog_fails():
    out = evaluate(CRITERIA, student(cgpa=8.5, active_backlogs=1))
    assert out == {"result": INELIGIBLE, "reasons": ["1 active backlog, 0 allowed"]}


def test_missing_twelfth_needs_review():
    out = evaluate(CRITERIA, student(branch="IT", cgpa=8.0, twelfth_score=None))
    assert out["result"] == NEEDS_REVIEW
    assert out["reasons"] == ["12th missing"]


def test_unknown_backlogs_are_not_zero():
    out = evaluate(CRITERIA, student(cgpa=8.0, active_backlogs=None))
    assert out == {"result": NEEDS_REVIEW, "reasons": ["Active backlogs missing"]}


def test_every_failure_is_listed():
    out = evaluate(CRITERIA, student(branch="ECE", cgpa=6.5, active_backlogs=2))
    assert out["result"] == INELIGIBLE
    assert out["reasons"] == [
        "Branch ECE is not in CSE, IT",
        "CGPA 6.5 out of 10 is below 7 out of 10",
        "2 active backlogs, 0 allowed",
    ]


def test_self_reported_value_needs_review():
    out = evaluate(CRITERIA, student(cgpa=8.0, verification={**VERIFIED, "cgpa": "self_reported"}))
    assert out == {"result": NEEDS_REVIEW, "reasons": ["CGPA not verified yet"]}


def test_failure_wins_over_review():
    out = evaluate(CRITERIA, student(cgpa=6.0, active_backlogs=None))
    assert out["result"] == INELIGIBLE


def test_diploma_route_with_diploma_rule():
    rules = {**CRITERIA, "min_diploma": 60, "diploma_scale": "percent"}
    diploma = student(twelfth_route="diploma", twelfth_score=None, diploma_score=70, diploma_scale="percent")
    assert evaluate(rules, diploma)["result"] == ELIGIBLE


def test_diploma_route_with_only_twelfth_rule_needs_review():
    diploma = student(twelfth_route="diploma", twelfth_score=None, diploma_score=70, diploma_scale="percent")
    out = evaluate(CRITERIA, diploma)
    assert out["result"] == NEEDS_REVIEW
    assert "diploma students" in out["reasons"][0]


def test_batch_not_in_list():
    out = evaluate(CRITERIA, student(graduation_year=2026))
    assert out == {"result": INELIGIBLE, "reasons": ["Batch 2026 is not in 2027"]}


def test_scales_are_never_converted():
    out = evaluate(CRITERIA, student(cgpa=3.5, cgpa_scale="4"))
    assert out["result"] == NEEDS_REVIEW
    assert "the college must check it" in out["reasons"][0]
    out = evaluate(CRITERIA, student(tenth_score=9.2, tenth_scale="10"))
    assert out["result"] == NEEDS_REVIEW


def test_no_rules_means_everyone_is_eligible():
    assert evaluate({}, {})["result"] == ELIGIBLE
    assert evaluate({}, None)["result"] == ELIGIBLE


def test_no_profile_with_rules_needs_review():
    out = evaluate(CRITERIA, None)
    assert out["result"] == NEEDS_REVIEW
    assert "Batch missing" in out["reasons"]


def test_lists_match_without_case():
    assert evaluate({"branches": ["cse"]}, student())["result"] == ELIGIBLE


def test_not_applicable_route_with_twelfth_rule_needs_review():
    out = evaluate(CRITERIA, student(twelfth_route="not_applicable", twelfth_score=None))
    assert out["result"] == NEEDS_REVIEW
