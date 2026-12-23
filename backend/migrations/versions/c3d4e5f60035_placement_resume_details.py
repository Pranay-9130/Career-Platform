"""Store student-confirmed resume details on the placement profile."""
from alembic import op
import sqlalchemy as sa

revision = "c3d4e5f60035"
down_revision = "b2c3d4e50034"
branch_labels = None
depends_on = None


def upgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("placement_profiles")}
    if "resume_details" not in columns:
        op.add_column("placement_profiles", sa.Column("resume_details", sa.JSON(), nullable=True))
    if "resume_imported_at" not in columns:
        op.add_column("placement_profiles", sa.Column("resume_imported_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("placement_profiles")}
    if "resume_imported_at" in columns:
        op.drop_column("placement_profiles", "resume_imported_at")
    if "resume_details" in columns:
        op.drop_column("placement_profiles", "resume_details")
