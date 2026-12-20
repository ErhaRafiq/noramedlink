"""doctor diagnoses (with version history) and suggested tests

Additive and guarded: three new tables, each created only when missing. Nothing existing is changed.
Downgrade refuses to run when any of them holds rows.

Revision ID: 0036
Revises: 0035
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0036"
down_revision: Union[str, None] = "0035"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

NOW = sa.text("now()")


def _has(table: str) -> bool:
    return table in sa.inspect(op.get_bind()).get_table_names()


def upgrade() -> None:
    if not _has("diagnoses"):
        op.create_table(
            "diagnoses",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("patient_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("doctor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("doctor_name", sa.String(160), nullable=False),
            sa.Column("status", sa.String(12), nullable=False, server_default="draft"),
            sa.Column("current_version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("patient_seen_at", sa.DateTime(timezone=True), nullable=True),
            sa.CheckConstraint("status IN ('draft', 'published', 'resolved')", name="ck_diagnoses_status"),
        )
        op.create_index("ix_diagnoses_id", "diagnoses", ["id"])
        op.create_index("diagnoses_patient_id_created_at_idx", "diagnoses", ["patient_id", "created_at"])
    if not _has("diagnosis_versions"):
        op.create_table(
            "diagnosis_versions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("diagnosis_id", sa.Integer(), sa.ForeignKey("diagnoses.id", ondelete="CASCADE"), nullable=False),
            sa.Column("version", sa.Integer(), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("icd_code", sa.String(10), nullable=True),
            sa.Column("severity", sa.String(10), nullable=False),
            sa.Column("patient_summary", sa.Text(), nullable=False),
            sa.Column("notes_doc", sa.JSON(), nullable=False),
            sa.Column("symptoms", sa.JSON(), nullable=False),
            sa.Column("advice", sa.Text(), nullable=True),
            sa.Column("follow_up_date", sa.Date(), nullable=True),
            sa.Column("prescription_ids", sa.JSON(), nullable=False),
            sa.Column("edited_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("change_note", sa.String(300), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.UniqueConstraint("diagnosis_id", "version", name="uq_diagnosis_versions_version"),
        )
        op.create_index("ix_diagnosis_versions_id", "diagnosis_versions", ["id"])
        op.create_index("ix_diagnosis_versions_diagnosis_id", "diagnosis_versions", ["diagnosis_id"])
    if not _has("test_orders"):
        op.create_table(
            "test_orders",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("patient_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("doctor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("doctor_name", sa.String(160), nullable=False),
            sa.Column("diagnosis_id", sa.Integer(), sa.ForeignKey("diagnoses.id", ondelete="SET NULL"), nullable=True),
            sa.Column("name", sa.String(160), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("urgency", sa.String(10), nullable=False, server_default="routine"),
            sa.Column("prep", sa.Text(), nullable=True),
            sa.Column("due_date", sa.Date(), nullable=True),
            sa.Column("status", sa.String(12), nullable=False, server_default="suggested"),
            sa.Column("done_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("report_id", sa.Integer(), sa.ForeignKey("patient_reports.id", ondelete="SET NULL"), nullable=True),
            sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("patient_seen_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=NOW),
            sa.CheckConstraint("status IN ('suggested', 'done', 'cancelled')", name="ck_test_orders_status"),
            sa.CheckConstraint("urgency IN ('routine', 'soon', 'urgent')", name="ck_test_orders_urgency"),
        )
        op.create_index("ix_test_orders_id", "test_orders", ["id"])
        op.create_index("test_orders_patient_id_created_at_idx", "test_orders", ["patient_id", "created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    for table in ("test_orders", "diagnosis_versions", "diagnoses"):
        if _has(table) and bind.execute(sa.text(f"SELECT 1 FROM {table} LIMIT 1")).first() is not None:
            raise RuntimeError(f"Refusing to drop {table}: it holds rows.")
    for table in ("test_orders", "diagnosis_versions", "diagnoses"):
        if _has(table):
            op.drop_table(table)
