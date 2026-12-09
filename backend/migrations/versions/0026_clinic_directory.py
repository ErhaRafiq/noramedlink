"""a directory of real clinics and doctors (unverified, not on Nora) for the home-visit screen

Additive and guarded: one new table, skipped if it exists. Nothing existing is changed. The table has no link to users,
doctor profiles, requests or offers on purpose: its rows can never be matched or offered a request. Downgrade refuses
while the table holds rows, so nothing is lost silently (remove them with scripts/import_clinic_directory.py first).

Revision ID: 0026
Revises: 0025
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0026"
down_revision: Union[str, None] = "0025"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if "clinic_directory" in set(sa.inspect(op.get_bind()).get_table_names()):
        return
    op.create_table(
        "clinic_directory",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("listing_key", sa.String(40), nullable=False, unique=True),
        sa.Column("title", sa.String(250), nullable=False),
        sa.Column("category", sa.String(120), nullable=True),
        sa.Column("specialty", sa.String(30), nullable=False),
        sa.Column("address", sa.String(600), nullable=True),
        sa.Column("phone", sa.String(40), nullable=True),
        sa.Column("rating", sa.Float(), nullable=True),
        sa.Column("review_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("source", sa.String(80), nullable=False),
        sa.Column("collected_on", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("latitude >= -90 AND latitude <= 90", name="clinic_directory_latitude_range"),
        sa.CheckConstraint("longitude >= -180 AND longitude <= 180", name="clinic_directory_longitude_range"),
    )
    op.create_index("clinic_directory_specialty_idx", "clinic_directory", ["specialty"])


def downgrade() -> None:
    bind = op.get_bind()
    if "clinic_directory" not in set(sa.inspect(bind).get_table_names()):
        return
    if bind.execute(sa.text("SELECT count(*) FROM clinic_directory")).scalar():
        raise RuntimeError("clinic_directory holds rows; remove them with scripts/import_clinic_directory.py first.")
    op.drop_index("clinic_directory_specialty_idx", table_name="clinic_directory")
    op.drop_table("clinic_directory")
