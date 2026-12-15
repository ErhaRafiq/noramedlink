"""consultations: a doctor's consultation with its retrieved history, and its step-by-step governance log

Additive and guarded: two new tables, each created only when missing. Nothing existing is changed. A completed
consultation is never edited (a correction is a new row pointing back with supersedes_id). Downgrade refuses while
either table holds rows, so no clinical record is dropped silently.

Revision ID: 0030
Revises: 0029
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0030"
down_revision: Union[str, None] = "0029"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("consultation_events", "consultations")


def _tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade() -> None:
    existing = _tables()
    if "consultations" not in existing:
        op.create_table(
            "consultations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("patient_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("doctor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("doctor_name", sa.String(160), nullable=False),
            sa.Column("status", sa.String(20), server_default="draft", nullable=False),
            sa.Column(
                "supersedes_id", sa.Integer(), sa.ForeignKey("consultations.id", ondelete="SET NULL"), nullable=True
            ),
            sa.Column("symptoms", sa.JSON(), nullable=False),
            sa.Column("observations", sa.Text(), nullable=True),
            sa.Column("findings", sa.JSON(), nullable=False),
            sa.Column("history_snapshot", sa.JSON(), nullable=False),
            sa.Column("extraction", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_consultations_id", "consultations", ["id"])
        op.create_index(
            "consultations_patient_id_created_at_idx", "consultations", ["patient_id", "created_at"]
        )
    if "consultation_events" not in existing:
        op.create_table(
            "consultation_events",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "consultation_id", sa.Integer(), sa.ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False
            ),
            sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("step", sa.String(40), nullable=False),
            sa.Column("detail", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_consultation_events_id", "consultation_events", ["id"])
        op.create_index("ix_consultation_events_consultation_id", "consultation_events", ["consultation_id"])


def downgrade() -> None:
    bind = op.get_bind()
    existing = _tables()
    for table in TABLES:
        if table in existing and bind.execute(sa.text(f"SELECT 1 FROM {table} LIMIT 1")).first() is not None:
            raise RuntimeError(f"Refusing to drop {table}: it holds consultation records. Remove them deliberately first.")
    for table in TABLES:
        if table in existing:
            op.drop_table(table)
