"""Native workbook input uses the same bounded CSV validators."""
import base64
import io

import pytest
from fastapi import HTTPException
from openpyxl import Workbook

from app.services.spreadsheet_import import spreadsheet_csv
from app.api.routes.institutions import _parse_roster
from app.api.routes.preparation_practice import parse_bank, BANK_COLUMNS


def workbook(rows):
    book = Workbook()
    for row in rows:
        book.active.append(row)
    output = io.BytesIO()
    book.save(output)
    return base64.b64encode(output.getvalue()).decode()


def test_roster_xlsx_validates_and_preserves_text_roll():
    rows = [["full_name", "roll_number", "email"], ["Student", "00123", "student@example.com"]]
    data, errors = _parse_roster(spreadsheet_csv(None, workbook(rows), 1000, 7))
    assert not errors and data[0][1]["roll_number"] == "00123"


def test_bank_xlsx_and_formula_rejection():
    rows = [BANK_COLUMNS, ["x1", "Aptitude", "Addition", "beginner", "What is 1+1?", "1", "2", "3", "4", "B", "One plus one is two", "Reviewed staging unit"]]
    data, errors = parse_bank(spreadsheet_csv(None, workbook(rows), 500, 12))
    assert not errors and len(data) == 1
    with pytest.raises(HTTPException, match="formula"):
        spreadsheet_csv(None, workbook([["full_name", "roll_number", "email"], ["=1+1", "R1", "student@example.com"]]), 1000, 7)
    with pytest.raises(HTTPException):
        spreadsheet_csv("text", workbook(rows), 500, 12)
