"""visit streaks and scores: points events, badges, and check-in / start / finish times

Additive and guarded. New tables `points_events` and `user_badges`; new columns on appointments (three nullable
times), patient_profiles (score, streak, best streak, freezes) and doctor_profiles (score, clinic streak, best,
patients seen, leaderboard opt-in). Everyone starts at zero. Downgrade refuses to run when any event exists.

Revision ID: 0037
Revises: 0036
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0037"
down_revision: Union[str, None] = "0036"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add(table: str, column: sa.Column) -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}
    if column.name not in existing:
        op.add_column(table, column)


def _int(name: str, default: str) -> sa.Column:
    return sa.Column(name, sa.Integer(), nullable=False, server_default=default)


def upgrade() -> None:
    for name in ("checked_in_at", "started_at", "completed_at"):
        _add("appointments", sa.Column(name, sa.DateTime(timezone=True), nullable=True))
    _add("patient_profiles", _int("care_score", "0"))
    _add("patient_profiles", _int("current_streak", "0"))
    _add("patient_profiles", _int("best_streak", "0"))
    _add("patient_profiles", _int("streak_freezes", "1"))
    _add("doctor_profiles", _int("doctor_score", "0"))
    _add("doctor_profiles", _int("clinic_streak", "0"))
    _add("doctor_profiles", _int("best_clinic_streak", "0"))
    _add("doctor_profiles", _int("patients_seen", "0"))
    _add("doctor_profiles", sa.Column("show_on_leaderboard", sa.Boolean(), nullable=False, server_default=sa.false()))

    tables = sa.inspect(op.get_bind()).get_table_names()
    if "points_events" not in tables:
        op.create_table(
            "points_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("role", sa.String(10), nullable=False),
            sa.Column("appointment_id", sa.Integer(), sa.ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True),
            sa.Column("event_date", sa.Date(), nullable=True),
            sa.Column("type", sa.String(30), nullable=False),
            sa.Column("points", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        )
        op.create_index("ix_points_events_id", "points_events", ["id"])
        op.create_index("points_events_user_id_created_at_idx", "points_events", ["user_id", "created_at"])
        op.create_index(
            "points_events_once_per_appointment_uq",
            "points_events",
            ["user_id", "type", "appointment_id"],
            unique=True,
            postgresql_where=sa.text("appointment_id IS NOT NULL"),
        )
        op.create_index(
            "points_events_once_per_day_uq",
            "points_events",
            ["user_id", "type", "event_date"],
            unique=True,
            postgresql_where=sa.text("event_date IS NOT NULL"),
        )
    if "user_badges" not in tables:
        op.create_table(
            "user_badges",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("badge_id", sa.String(30), nullable=False),
            sa.Column("earned_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
            sa.UniqueConstraint("user_id", "badge_id", name="uq_user_badges_user_badge"),
        )
        op.create_index("ix_user_badges_user_id", "user_badges", ["user_id"])


def downgrade() -> None:
    bind = op.get_bind()
    tables = sa.inspect(bind).get_table_names()
    if "points_events" in tables and bind.execute(sa.text("SELECT 1 FROM points_events LIMIT 1")).first() is not None:
        raise RuntimeError("Refusing to drop points_events: it holds the scores people earned.")
    for table in ("user_badges", "points_events"):
        if table in tables:
            op.drop_table(table)
