"""menstrual cycle tracking: settings, periods and daily logs

Additive and guarded: three new tables, each created only when missing. Nothing existing is changed. Downgrade
refuses while any of them holds rows, so nobody's cycle data is dropped silently (a person can erase their own with
"Delete all cycle data" in the app).

Revision ID: 0028
Revises: 0027
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0028"
down_revision: Union[str, None] = "0027"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("cycle_day_logs", "cycle_periods", "cycle_settings")


def _tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade() -> None:
    existing = _tables()
    if "cycle_settings" not in existing:
        op.create_table(
            "cycle_settings",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("usual_cycle_length", sa.Integer(), nullable=False),
            sa.Column("usual_period_length", sa.Integer(), nullable=False),
            sa.Column("share_with_doctors", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("user_id"),
            sa.CheckConstraint("usual_cycle_length BETWEEN 15 AND 90", name="ck_cycle_settings_cycle_length"),
            sa.CheckConstraint("usual_period_length BETWEEN 1 AND 15", name="ck_cycle_settings_period_length"),
        )
    if "cycle_periods" not in existing:
        op.create_table(
            "cycle_periods",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("start_date", sa.Date(), nullable=False),
            sa.Column("end_date", sa.Date(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("user_id", "start_date", name="uq_cycle_periods_user_start"),
            sa.CheckConstraint("end_date IS NULL OR end_date >= start_date", name="ck_cycle_periods_order"),
            sa.CheckConstraint(
                "end_date IS NULL OR end_date - start_date <= 14", name="ck_cycle_periods_max_length"
            ),
        )
    if "cycle_day_logs" not in existing:
        op.create_table(
            "cycle_day_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("log_date", sa.Date(), nullable=False),
            sa.Column("flow", sa.String(10), nullable=True),
            sa.Column("symptoms", sa.JSON(), nullable=False),
            sa.Column("moods", sa.JSON(), nullable=False),
            sa.Column("temperature_c", sa.Numeric(4, 2), nullable=True),
            sa.Column("note", sa.String(500), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("user_id", "log_date", name="uq_cycle_day_logs_user_date"),
            sa.CheckConstraint(
                "temperature_c IS NULL OR temperature_c BETWEEN 34 AND 42", name="ck_cycle_day_logs_temp"
            ),
        )
        op.create_index("ix_cycle_day_logs_user_id", "cycle_day_logs", ["user_id"])


def downgrade() -> None:
    bind = op.get_bind()
    present = [t for t in TABLES if t in _tables()]
    for table in present:
        if bind.execute(sa.text(f"SELECT count(*) FROM {table}")).scalar():  # noqa: S608 - fixed table names
            raise RuntimeError(f"{table} holds rows; they are personal data and this downgrade will not delete them.")
    if "cycle_day_logs" in present:
        op.drop_index("ix_cycle_day_logs_user_id", table_name="cycle_day_logs")
    for table in present:
        op.drop_table(table)
