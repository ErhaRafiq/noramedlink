"""a meeting link on online appointments; admin alerts; a counter of failed sign-ins

Additive and guarded (each piece is skipped if it already exists): one nullable column on appointments and
two new tables. Nothing existing is changed or filled in. Downgrade refuses while the new tables hold rows or an
appointment has a link, so nothing is lost silently.

Revision ID: 0025
Revises: 0024
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0025"
down_revision: Union[str, None] = "0024"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "meeting_url" not in {c["name"] for c in inspector.get_columns("appointments")}:
        op.add_column("appointments", sa.Column("meeting_url", sa.String(500), nullable=True))
    tables = set(inspector.get_table_names())
    if "admin_alerts" not in tables:
        op.create_table(
            "admin_alerts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("kind", sa.String(40), nullable=False),
            sa.Column("severity", sa.String(10), nullable=False, server_default="warning"),
            sa.Column("title", sa.String(160), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("subject_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("acknowledged_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        )
        op.create_index("admin_alerts_open_idx", "admin_alerts", ["acknowledged_at", "created_at"])
        # One open alert per kind and account: a second burst of failures updates it instead of adding another.
        op.create_index(
            "admin_alerts_open_uq",
            "admin_alerts",
            ["kind", "subject_user_id"],
            unique=True,
            postgresql_where=sa.text("acknowledged_at IS NULL"),
        )
    if "login_failures" not in tables:
        op.create_table(
            "login_failures",
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())
    for table in ("admin_alerts", "login_failures"):
        if table in tables and bind.execute(sa.text(f"SELECT count(*) FROM {table}")).scalar():
            raise RuntimeError(f"Refusing to downgrade: {table} holds rows. Export or delete them first.")
    if "meeting_url" in {c["name"] for c in inspector.get_columns("appointments")}:
        if bind.execute(sa.text("SELECT count(*) FROM appointments WHERE meeting_url IS NOT NULL")).scalar():
            raise RuntimeError("Refusing to downgrade: an appointment has a meeting link. Clear the links first.")
    for table in ("login_failures", "admin_alerts"):
        if table in tables:
            op.drop_table(table)
    if "meeting_url" in {c["name"] for c in inspector.get_columns("appointments")}:
        op.drop_column("appointments", "meeting_url")
