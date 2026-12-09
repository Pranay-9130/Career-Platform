from app.core.http_headers import content_disposition


def test_plain_ascii_name_is_unchanged():
    assert content_disposition("attachment", "guide.pdf") == 'attachment; filename="guide.pdf"'


def test_non_ascii_name_gets_ascii_fallback_and_utf8_form():
    value = content_disposition("inline", "José Resume.pdf")
    assert value == "inline; filename=\"Jose Resume.pdf\"; filename*=UTF-8''Jos%C3%A9%20Resume.pdf"
    value.encode("latin-1")


def test_name_with_no_ascii_letters_falls_back_to_download():
    value = content_disposition("attachment", "राहुल.pdf")
    assert value.startswith('attachment; filename="download.pdf"; filename*=UTF-8\'\'')
    value.encode("latin-1")


def test_quotes_and_line_breaks_cannot_break_the_header():
    value = content_disposition("attachment", 'a"b\r\nSet-Cookie: x.pdf')
    assert "\r" not in value and "\n" not in value
    assert 'filename="a\'b  Set-Cookie: x.pdf"' in value
