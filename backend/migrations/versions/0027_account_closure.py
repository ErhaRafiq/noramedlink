"""deactivate, delete and change-email support on users

Additive and guarded: three nullable columns on users, each added only when missing. Nothing existing is changed.
Downgrade refuses while any account is deactivated, deleted or waiting on an email change, so nothing is lost silently.

Revision ID: 0027
Revises: 0026
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0027"
down_revision: Union[str, None] = "0026"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = (
    ("deactivated_at", sa.DateTime(timezone=True)),
    ("deleted_at", sa.DateTime(timezone=True)),
    ("pending_email", sa.String(255)),
)


def upgrade() -> None:
    existing = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("users")}
    for name, kind in COLUMNS:
        if name not in existing:
            op.add_column("users", sa.Column(name, kind, nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    used = bind.execute(
        sa.text(
            "SELECT count(*) FROM users WHERE deactivated_at IS NOT NULL OR deleted_at IS NOT NULL "
            "OR pending_email IS NOT NULL"
        )
    ).scalar()
    if used:
        raise RuntimeError(
            f"{used} account(s) are deactivated, deleted or waiting on an email change; the downgrade would lose that."
        )
    existing = {column["name"] for column in sa.inspect(bind).get_columns("users")}
    for name, _ in reversed(COLUMNS):
        if name in existing:
            op.drop_column("users", name)
