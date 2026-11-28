"""doctor gender, home-visit fee, demo marker and PMDC source; a request's preferred doctor gender

Additive and guarded: four nullable or defaulted columns on doctor_profiles and one on home_visit_requests.
Nothing existing is changed or filled in (is_demo defaults to false; the others stay empty).

Revision ID: 0024
Revises: 0023
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0024"
down_revision: Union[str, None] = "0023"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PROFILE_COLUMNS = ("gender", "home_visit_fee", "is_demo", "pmdc_source")


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    existing = {c["name"] for c in inspector.get_columns("doctor_profiles")}
    if "gender" not in existing:
        op.add_column("doctor_profiles", sa.Column("gender", sa.String(10), nullable=True))
    if "home_visit_fee" not in existing:
        op.add_column("doctor_profiles", sa.Column("home_visit_fee", sa.Integer(), nullable=True))
    if "is_demo" not in existing:
        op.add_column("doctor_profiles", sa.Column("is_demo", sa.Boolean(), server_default=sa.false(), nullable=False))
    if "pmdc_source" not in existing:
        op.add_column("doctor_profiles", sa.Column("pmdc_source", sa.String(20), nullable=True))
    requests = {c["name"] for c in inspector.get_columns("home_visit_requests")}
    if "preferred_gender" not in requests:
        op.add_column("home_visit_requests", sa.Column("preferred_gender", sa.String(10), nullable=True))


def downgrade() -> None:
    # The columns hold what doctors entered and what the demo seed recorded: refuse while any of it exists.
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = {c["name"] for c in inspector.get_columns("doctor_profiles")}
    used = bind.execute(
        sa.text(
            "SELECT COUNT(*) FROM doctor_profiles WHERE gender IS NOT NULL OR home_visit_fee IS NOT NULL "
            "OR is_demo OR pmdc_source IS NOT NULL"
        )
    ).scalar() if {"gender", "home_visit_fee", "is_demo", "pmdc_source"} <= existing else 0
    preferred = bind.execute(
        sa.text("SELECT COUNT(*) FROM home_visit_requests WHERE preferred_gender IS NOT NULL")
    ).scalar() if "preferred_gender" in {c["name"] for c in inspector.get_columns("home_visit_requests")} else 0
    if used or preferred:
        raise RuntimeError("0024 cannot be downgraded: doctor genders, fees, demo markers or preferences are recorded.")
    if "preferred_gender" in {c["name"] for c in inspector.get_columns("home_visit_requests")}:
        op.drop_column("home_visit_requests", "preferred_gender")
    for column in reversed(PROFILE_COLUMNS):
        if column in existing:
            op.drop_column("doctor_profiles", column)
