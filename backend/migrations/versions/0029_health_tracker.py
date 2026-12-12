"""health tracker: numeric blood pressure and sugar readings, and the patient's tracker settings

Additive and guarded: two new tables, each created only when missing. Nothing existing is changed (the old `vitals`
and `patient_vitals` tables stay as they are). `vitals_settings` has no backfill: a patient with no row has the
defaults (doctors with an access grant may see the summary; no reminders). Downgrade refuses while either table holds
rows, so nobody's readings are dropped silently (a person can erase their own in the app).

Revision ID: 0029
Revises: 0028
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0029"
down_revision: Union[str, None] = "0028"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("vital_readings", "vitals_settings")


def _tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade() -> None:
    existing = _tables()
    if "vital_readings" not in existing:
        op.create_table(
            "vital_readings",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("kind", sa.String(10), nullable=False),
            sa.Column("systolic", sa.Integer(), nullable=True),
            sa.Column("diastolic", sa.Integer(), nullable=True),
            sa.Column("glucose_mg_dl", sa.Numeric(5, 1), nullable=True),
            sa.Column("context", sa.String(12), nullable=True),
            sa.Column("measured_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("note", sa.String(200), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.CheckConstraint("kind IN ('bp', 'sugar')", name="ck_vital_readings_kind"),
            sa.CheckConstraint(
                "kind <> 'bp' OR (systolic BETWEEN 50 AND 300 AND diastolic BETWEEN 30 AND 200 AND systolic > diastolic)",
                name="ck_vital_readings_bp",
            ),
            sa.CheckConstraint(
                "kind <> 'sugar' OR (glucose_mg_dl BETWEEN 20 AND 600 AND context IN ('fasting', 'after_meal', 'random'))",
                name="ck_vital_readings_sugar",
            ),
        )
        op.create_index("ix_vital_readings_user_kind_time", "vital_readings", ["user_id", "kind", "measured_at"])
    if "vitals_settings" not in existing:
        op.create_table(
            "vitals_settings",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("share_with_doctors", sa.Boolean(), nullable=False, server_default=sa.text("true")),
            sa.Column("remind_bp", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("remind_sugar", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("remind_weight", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("user_id"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    present = [t for t in TABLES if t in _tables()]
    for table in present:
        if bind.execute(sa.text(f"SELECT count(*) FROM {table}")).scalar():  # noqa: S608 - fixed table names
            raise RuntimeError(f"{table} holds rows; they are personal data and this downgrade will not delete them.")
    if "vital_readings" in present:
        op.drop_index("ix_vital_readings_user_kind_time", table_name="vital_readings")
    for table in present:
        op.drop_table(table)
