"""Helpers for HTTP headers that carry user-supplied text."""
import unicodedata
from urllib.parse import quote


def content_disposition(disposition: str, filename: str) -> str:
    """Build a Content-Disposition value that is safe for any file name.

    HTTP headers are Latin-1, so a name such as "राहुल_Resume.pdf" would make the
    response fail. Send an ASCII fallback in ``filename`` and the real name in
    ``filename*`` (RFC 6266), which every current browser prefers.
    """
    name = (filename or "download").replace("\r", " ").replace("\n", " ")
    ascii_name = (
        unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    )
    ascii_name = ascii_name.replace("\\", "_").replace('"', "'").strip()
    stem, dot, ext = ascii_name.rpartition(".")
    if not ascii_name or (dot and not stem.strip(" ._-")):
        ascii_name = f"download{dot}{ext}" if dot else "download"
    value = f'{disposition}; filename="{ascii_name}"'
    if ascii_name != name:
        value += f"; filename*=UTF-8''{quote(name, safe='')}"
    return value
