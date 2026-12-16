"""Campus drive exports must not let a student's text run as a spreadsheet formula."""
from app.services.campus_drives import export_cell


def test_formula_starts_are_quoted_like_other_exports():
    for start in ("=", "+", "-", "@", "\t", "\r"):
        assert export_cell("name", f"{start}cmd") == f"'{start}cmd"


def test_plain_text_lists_and_cgpa_are_left_alone():
    assert export_cell("name", "Meera Rao") == "Meera Rao"
    assert export_cell("reasons", ["CGPA below 7", "Backlogs"]) == "CGPA below 7; Backlogs"
    assert export_cell("result", "not_eligible") == "not eligible"
    assert export_cell("cgpa", "-1") == "-1"
    assert export_cell("name", None) == ""
