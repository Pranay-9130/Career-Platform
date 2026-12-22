"""Eligibility engine for campus drives (AspirePath 2.0, P3). Pure functions, no database.

Rules (see next-work/aspirepath-2.0/ELIGIBILITY.md):
- A rule set to None is no restriction. Every set rule must pass. Lists are alternatives.
- Minimums are inclusive (>=), maximums too (<=).
- Degrees and branches compare by standard identifier (academic_names), so "b TECH" = "B.Tech" and
  "Computer Science" = "CSE".
- Scores compare only on the same scale. CGPA is never converted to a percentage.
- Unknown is never zero: a missing value fails nothing and passes nothing, it means needs_review.
- eligible needs every value used to be verified by the college.
- ineligible lists every known failure, not just the first.
"""
from typing import Any, Callable, Mapping, Optional

from app.services.academic_names import branch_key, degree_key

ELIGIBLE = "eligible"
INELIGIBLE = "ineligible"
NEEDS_REVIEW = "needs_review"

CRITERIA_FIELDS = (
    "degrees", "branches", "batches", "min_cgpa", "cgpa_scale", "min_tenth", "tenth_scale", "min_twelfth",
    "twelfth_scale", "min_diploma", "diploma_scale", "max_active_backlogs", "max_historical_backlogs",
    "max_gap_months",
)

SCALE_WORDS = {"percent": "%", "10": " out of 10", "5": " out of 5", "4": " out of 4"}


def _num(value: float) -> str:
    return f"{value:g}" if float(value) != int(value) else str(int(value))


def _show(value: float, scale: Optional[str]) -> str:
    return f"{_num(value)}{SCALE_WORDS.get(scale or 'percent', '')}"


def _plural(count: int, word: str) -> str:
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


class _Check:
    def __init__(self, profile: Mapping[str, Any]):
        self.profile = profile
        self.verification = profile.get("verification") or {}
        self.failures: list[str] = []
        self.review: list[str] = []

    def value(self, field: str, label: str):
        """The value, or None after noting it as missing. Notes a value that is not verified yet."""
        value = self.profile.get(field)
        if value is None or value == "":
            self.review.append(f"{label} missing")
            return None
        if self.verification.get(field) != "verified":
            self.review.append(f"{label} not verified yet")
        return value

    def one_of(self, field: str, label: str, allowed: list, key: Optional[Callable] = None) -> None:
        value = self.value(field, label)
        if value is None:
            return
        key = key or (lambda item: str(item).strip().lower())
        wanted = {key(item) for item in allowed}
        if key(value) not in wanted:
            self.failures.append(f"{label} {value} is not in {', '.join(str(a) for a in allowed)}")

    def minimum(self, field: str, scale_field: str, label: str, minimum: float, scale: Optional[str]) -> None:
        value = self.value(field, label)
        if value is None:
            return
        scale = scale or "percent"
        own = self.profile.get(scale_field) or None
        if own != scale:
            self.review.append(
                f"{label} is {_show(value, own)}, the drive asks {_show(minimum, scale)}; the college must check it"
            )
            return
        if float(value) < float(minimum):
            self.failures.append(f"{label} {_show(value, own)} is below {_show(minimum, scale)}")

    def maximum(self, field: str, label: str, maximum: int, word: str) -> None:
        value = self.value(field, label)
        if value is None:
            return
        if int(value) > int(maximum):
            self.failures.append(f"{_plural(int(value), word)}, {_num(maximum)} allowed")


def evaluate(criteria: Mapping[str, Any], profile: Optional[Mapping[str, Any]]) -> dict:
    """Return {"result": ..., "reasons": [...]} for one student and one criteria version.

    `profile` holds the placement profile values plus a "verification" map. None means the student has
    not started one, which is needs_review when the drive sets any rule.
    """
    rules = {k: criteria.get(k) for k in CRITERIA_FIELDS}
    enabled = criteria.get("enabled_criteria")
    active_keys = set(enabled) if enabled is not None else None
    def is_on(key: str) -> bool:
        return active_keys is None or key in active_keys
    if profile is None:
        profile = {}
    check = _Check(profile)

    if is_on("batches") and rules["batches"]:
        check.one_of("graduation_year", "Batch", rules["batches"])
    if is_on("degrees") and rules["degrees"]:
        check.one_of("degree", "Degree", rules["degrees"], degree_key)
    if is_on("branches") and rules["branches"]:
        check.one_of("branch", "Branch", rules["branches"], branch_key)
    if is_on("min_cgpa") and rules["min_cgpa"] is not None:
        check.minimum("cgpa", "cgpa_scale", "CGPA", rules["min_cgpa"], rules["cgpa_scale"] or "10")
    if is_on("min_tenth") and rules["min_tenth"] is not None:
        check.minimum("tenth_score", "tenth_scale", "10th", rules["min_tenth"], rules["tenth_scale"])

    twelfth = rules["min_twelfth"] if is_on("min_twelfth") else None
    diploma = rules["min_diploma"] if is_on("min_diploma") else None
    if twelfth is not None or diploma is not None:
        route = profile.get("twelfth_route")
        if not route:
            check.review.append("12th or diploma marks missing")
        elif route == "12th":
            if twelfth is not None:
                check.minimum("twelfth_score", "twelfth_scale", "12th", twelfth, rules["twelfth_scale"])
            else:
                check.review.append("Drive sets only a diploma rule; the college must check 12th students")
        elif route == "diploma":
            if diploma is not None:
                check.minimum("diploma_score", "diploma_scale", "Diploma", diploma, rules["diploma_scale"])
            else:
                check.review.append("Drive sets only a 12th rule; the college must check diploma students")
        else:
            check.review.append("No 12th or diploma marks; the college must check this rule")

    if is_on("max_active_backlogs") and rules["max_active_backlogs"] is not None:
        check.maximum("active_backlogs", "Active backlogs", rules["max_active_backlogs"], "active backlog")
    if is_on("max_historical_backlogs") and rules["max_historical_backlogs"] is not None:
        check.maximum("historical_backlogs", "Backlogs ever", rules["max_historical_backlogs"], "backlog ever")
    if is_on("max_gap_months") and rules["max_gap_months"] is not None:
        check.maximum("education_gap_months", "Education gap", rules["max_gap_months"], "month gap")

    if check.failures:
        return {"result": INELIGIBLE, "reasons": check.failures}
    if check.review:
        return {"result": NEEDS_REVIEW, "reasons": check.review}
    return {"result": ELIGIBLE, "reasons": []}


def profile_values(profile) -> Optional[dict]:
    """PlacementProfile row to the mapping `evaluate` reads."""
    if profile is None:
        return None
    fields = (
        "degree", "branch", "graduation_year", "cgpa", "cgpa_scale", "tenth_score", "tenth_scale", "twelfth_route",
        "twelfth_score", "twelfth_scale", "diploma_score", "diploma_scale", "active_backlogs",
        "historical_backlogs", "education_gap_months",
    )
    values = {field: getattr(profile, field) for field in fields}
    values["verification"] = dict(profile.verification or {})
    return values
