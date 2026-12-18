"""Standard names for degrees and branches, so "b TECH" matches "B.Tech" and "Computer Science" matches "CSE".

`degree_key` / `branch_key` turn free text into a standard identifier for comparing. Text we do not know
falls back to its letters and digits in lower case, so spacing, dots and case never cause a mismatch.
`standard_degree` / `standard_branch` give the label stored and shown for a known value.
"""
import re
from typing import Optional

# identifier: (label shown, spellings). Spellings are compared after _squash.
DEGREES = {
    "BTECH": ("B.Tech", ("btech", "bachelor of technology", "bachelors of technology", "bachelor in technology")),
    "BE": ("B.E.", ("be", "bachelor of engineering", "bachelors of engineering", "bachelor in engineering")),
    "MTECH": ("M.Tech", ("mtech", "master of technology", "masters of technology", "master in technology")),
    "ME": ("M.E.", ("me", "master of engineering", "masters of engineering", "master in engineering")),
    "BSC": ("B.Sc", ("bsc", "bachelor of science", "bachelors of science", "bachelor in science")),
    "MSC": ("M.Sc", ("msc", "master of science", "masters of science", "master in science")),
    "BCA": ("BCA", ("bca", "bachelor of computer applications", "bachelor of computer application")),
    "MCA": ("MCA", ("mca", "master of computer applications", "master of computer application")),
    "BCOM": ("B.Com", ("bcom", "bachelor of commerce")),
    "MCOM": ("M.Com", ("mcom", "master of commerce")),
    "BBA": ("BBA", ("bba", "bachelor of business administration")),
    "MBA": ("MBA", ("mba", "master of business administration", "pgdm")),
    "BA": ("B.A.", ("ba", "bachelor of arts")),
    "MA": ("M.A.", ("ma", "master of arts")),
    "BPHARM": ("B.Pharm", ("bpharm", "bpharma", "bachelor of pharmacy")),
    "DIPLOMA": ("Diploma", ("diploma", "polytechnic diploma")),
    "PHD": ("PhD", ("phd", "doctor of philosophy")),
}

BRANCHES = {
    "CSE": ("CSE", (
        "cse", "cs", "computer science", "computer science and engineering", "computer science engineering",
        "computer science and engg", "computer science engg", "cs and e", "computer engineering",
        "computer sciences",
    )),
    "CSE-AIML": ("CSE (AI and ML)", (
        "aiml", "csm", "cse aiml", "cse ai and ml", "ai and ml", "artificial intelligence and machine learning",
        "computer science and engineering artificial intelligence and machine learning",
        "computer science and engineering ai and ml", "cse artificial intelligence and machine learning",
    )),
    "CSE-DS": ("CSE (Data Science)", (
        "csd", "cse ds", "cse data science", "data science", "computer science and engineering data science",
    )),
    "AIDS": ("AI and DS", (
        "aids", "ai and ds", "artificial intelligence and data science",
    )),
    "IT": ("IT", ("it", "information technology")),
    "ECE": ("ECE", (
        "ece", "ec", "electronics and communication engineering", "electronics and communication",
        "electronics and communications engineering", "electronics and communications",
        "electronics communication engineering",
    )),
    "EEE": ("EEE", ("eee", "electrical and electronics engineering", "electrical and electronic engineering",
                    "electrical and electronics")),
    "EE": ("EE", ("ee", "electrical engineering")),
    "MECH": ("MECH", ("mech", "mechanical engineering", "mechanical", "mechanical engg")),
    "CIVIL": ("CIVIL", ("civil", "civil engineering", "ce civil", "civil engg")),
    "CHEM": ("CHEM", ("chem", "chemical engineering", "chemical")),
    "EIE": ("EIE", ("eie", "electronics and instrumentation engineering", "electronics and instrumentation")),
}


def _squash(text: str) -> str:
    """Lower case words only: "B.Tech" -> "btech", "Computer Science & Engg." -> "computer science and engg"."""
    text = str(text).lower().replace("&", " and ")
    text = re.sub(r"[.\u2019']", "", text)          # B.Tech -> btech, Bachelor's -> bachelors
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return re.sub(r"\b(b|m) (tech|e|sc|com|pharm|pharma)\b", r"\1\2", text)  # "b tech" -> "btech"


def _lookup(table: dict) -> dict:
    found = {}
    for key, (label, spellings) in table.items():
        for spelling in (key, label, *spellings):
            found[_squash(spelling)] = key
    return found


_DEGREE_LOOKUP = _lookup(DEGREES)
_BRANCH_LOOKUP = _lookup(BRANCHES)


def _key(text, lookup: dict) -> Optional[str]:
    if text is None or str(text).strip() == "":
        return None
    squashed = _squash(text)
    return lookup.get(squashed) or lookup.get(squashed.replace(" ", "")) or squashed.replace(" ", "")


def _split_degree(text: str) -> tuple[str, Optional[str]]:
    """ "B.Tech in Computer Science" -> ("B.Tech", "Computer Science"). Full names like
    "Bachelor of Technology" stay whole."""
    squashed = _squash(text)
    if squashed in _DEGREE_LOOKUP:
        return text, None
    words = squashed.split(" ")
    for cut in range(1, len(words)):
        head, rest = " ".join(words[:cut]), words[cut:]
        if head not in _DEGREE_LOOKUP:
            continue
        if rest[0] in ("in", "of") and len(rest) > 1:
            return head, " ".join(rest[1:])
        if _key(" ".join(rest), _BRANCH_LOOKUP) in BRANCHES:
            return head, " ".join(rest)
    return text, None


def degree_key(text) -> Optional[str]:
    if text is None or str(text).strip() == "":
        return None
    degree, _ = _split_degree(str(text))
    return _key(degree, _DEGREE_LOOKUP)


def branch_key(text) -> Optional[str]:
    return _key(text, _BRANCH_LOOKUP)


def branch_from_degree(text) -> Optional[str]:
    """The branch written inside a degree, as in "B.Tech in Computer Science", or None."""
    if text is None:
        return None
    return _split_degree(str(text))[1]


def standard_degree(text: Optional[str]) -> Optional[str]:
    """Known degree -> its standard label; unknown text is kept as typed (trimmed)."""
    if text is None or str(text).strip() == "":
        return text
    key = degree_key(text)
    return DEGREES[key][0] if key in DEGREES else str(text).strip()


def standard_branch(text: Optional[str]) -> Optional[str]:
    if text is None or str(text).strip() == "":
        return text
    key = branch_key(text)
    return BRANCHES[key][0] if key in BRANCHES else str(text).strip()


def degree_options() -> list[str]:
    return [label for label, _ in DEGREES.values()]


def branch_options() -> list[str]:
    return [label for label, _ in BRANCHES.values()]
