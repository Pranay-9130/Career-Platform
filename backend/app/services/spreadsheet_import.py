"""Bounded native Excel imports. Convert one worksheet to the existing CSV validation path."""
import base64
import binascii
import csv
import io
import zipfile

from fastapi import HTTPException
from openpyxl import load_workbook


def spreadsheet_csv(csv_text: str | None, xlsx_base64: str | None, max_rows: int, max_columns: int) -> str:
    if bool(csv_text) == bool(xlsx_base64):
        raise HTTPException(422, "Provide exactly one CSV or Excel workbook.")
    if csv_text:
        return csv_text
    try:
        raw = base64.b64decode(xlsx_base64, validate=True)
        if len(raw) > 750_000:
            raise ValueError("file exceeds limit")
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            files = archive.infolist()
            if len(files) > 100 or sum(item.file_size for item in files) > 8_000_000:
                raise ValueError("workbook exceeds expansion limit")
            if any(item.flag_bits & 1 or item.filename.startswith("xl/externalLinks/") for item in files):
                raise ValueError("external links or encrypted entries")
        book = load_workbook(io.BytesIO(raw), read_only=True, data_only=False, keep_links=False)
        try:
            if len(book.worksheets) != 1:
                raise ValueError("use one worksheet")
            sheet = book.worksheets[0]
            if (sheet.max_row or 0) > max_rows + 1 or (sheet.max_column or 0) > max_columns:
                raise ValueError("too many rows or columns")
            output = io.StringIO(newline="")
            writer = csv.writer(output)
            for index, row in enumerate(sheet.iter_rows(max_col=max_columns), start=1):
                if index > max_rows + 1:
                    raise ValueError("too many rows")
                if any(cell.data_type in {"f", "e"} for cell in row):
                    raise ValueError(f"formula or error in row {index}")
                values = ["" if cell.value is None else str(cell.value) for cell in row]
                if index == 1:
                    while values and not values[-1]:
                        values.pop()
                    width = len(values)
                else:
                    if any(values[width:]):
                        raise ValueError("data beyond template columns")
                    values = values[:width]
                if any(values):
                    writer.writerow(values)
                if output.tell() > 500_000:
                    raise ValueError("converted data exceeds size limit")
            return output.getvalue()
        finally:
            book.close()
    except (binascii.Error, zipfile.BadZipFile, ValueError, TypeError, KeyError, OSError) as exc:
        raise HTTPException(422, f"Excel workbook rejected: {exc}") from None
    except Exception:
        raise HTTPException(422, "Excel workbook could not be read. Use the template and save as .xlsx.") from None
