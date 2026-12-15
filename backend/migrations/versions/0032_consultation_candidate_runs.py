"""consultation candidate runs: the medicine-options result for a confirmed diagnosis, kept as it was shown

Additive and guarded: one new table, created only when missing. Nothing existing is changed. Downgrade refuses while the
table holds rows, so no record of what the doctor was shown is dropped silently.

Revision ID: 0032
Revises: 0031
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0032"
down_revision: Union[str, None] = "0031"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if "consultation_candidate_runs" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "consultation_candidate_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "consultation_id", sa.Integer(), sa.ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column(
            "diagnosis_id", sa.Integer(), sa.ForeignKey("consultation_diagnoses.id", ondelete="SET NULL"), nullable=True
        ),
        sa.Column("run_no", sa.Integer(), nullable=False),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("kb_version", sa.String(30), nullable=False),
        sa.Column("code", sa.String(10), nullable=False),
        sa.Column("assessment", sa.JSON(), nullable=False),
        sa.Column("outcome", sa.String(30), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_consultation_candidate_runs_id", "consultation_candidate_runs", ["id"])
    op.create_index(
        "ix_consultation_candidate_runs_consultation_id", "consultation_candidate_runs", ["consultation_id"]
    )


def downgrade() -> None:
    bind = op.get_bind()
    if "consultation_candidate_runs" not in sa.inspect(bind).get_table_names():
        return
    if bind.execute(sa.text("SELECT 1 FROM consultation_candidate_runs LIMIT 1")).first() is not None:
        raise RuntimeError("Refusing to drop consultation_candidate_runs: it holds recorded results.")
    op.drop_table("consultation_candidate_runs")
