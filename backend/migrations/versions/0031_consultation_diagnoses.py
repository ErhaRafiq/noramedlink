"""consultation diagnoses: ICD-10-CM candidates and the doctor's confirmation, per consultation

Additive and guarded: one new table, created only when missing. Nothing existing is changed. Downgrade refuses while
the table holds rows, so no clinical decision is dropped silently.

Revision ID: 0031
Revises: 0030
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0031"
down_revision: Union[str, None] = "0030"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if "consultation_diagnoses" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "consultation_diagnoses",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "consultation_id", sa.Integer(), sa.ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("entity_name", sa.String(200), nullable=True),
        sa.Column("entity_kind", sa.String(20), nullable=True),
        sa.Column("entity_certainty", sa.String(30), nullable=True),
        sa.Column("code", sa.String(10), nullable=False),
        sa.Column("description", sa.String(300), nullable=False),
        sa.Column("words_found", sa.Float(), nullable=True),
        sa.Column("uncertainty", sa.String(120), nullable=True),
        sa.Column("matched_text", sa.String(300), nullable=True),
        sa.Column("evidence", sa.JSON(), nullable=False),
        sa.Column("status", sa.String(12), server_default="candidate", nullable=False),
        sa.Column("note", sa.String(500), nullable=True),
        sa.Column("decided_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "status IN ('candidate', 'confirmed', 'rejected', 'superseded')", name="ck_consultation_diagnoses_status"
        ),
    )
    op.create_index("ix_consultation_diagnoses_id", "consultation_diagnoses", ["id"])
    op.create_index("ix_consultation_diagnoses_consultation_id", "consultation_diagnoses", ["consultation_id"])


def downgrade() -> None:
    bind = op.get_bind()
    if "consultation_diagnoses" not in sa.inspect(bind).get_table_names():
        return
    if bind.execute(sa.text("SELECT 1 FROM consultation_diagnoses LIMIT 1")).first() is not None:
        raise RuntimeError("Refusing to drop consultation_diagnoses: it holds diagnosis decisions.")
    op.drop_table("consultation_diagnoses")
