from app.main import POSTGRES_COLUMN_UPGRADES


def test_new_columns_on_existing_tables_are_added_at_startup():
    expected = {
        ("preparation_materials", "difficulty"),
        ("preparation_materials", "archived_at"),
        ("resumes", "internships"),
        ("resumes", "achievements"),
        ("projects", "is_featured"),
        ("projects", "ownership_confirmed_at"),
    }
    found = set()
    for statement in POSTGRES_COLUMN_UPGRADES:
        words = statement.split()
        assert "IF NOT EXISTS" in statement
        found.add((words[2], words[words.index("EXISTS") + 1]))
    assert expected <= found
