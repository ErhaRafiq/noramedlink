"""profile pictures: where the picture is and when it changed

Additive and guarded: two nullable columns on users, each added only when missing. Downgrade refuses to run, because
dropping them would forget which pictures people chose.

Revision ID: 0034
Revises: 0033
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0034"
down_revision: Union[str, None] = "0033"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add(table: str, column: sa.Column) -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}
    if column.name not in existing:
        op.add_column(table, column)


def upgrade() -> None:
    # Path of the saved picture under the uploads folder (never served from there directly), and a version for caching.
    _add("users", sa.Column("avatar_path", sa.String(255), nullable=True))
    _add("users", sa.Column("avatar_updated_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    raise RuntimeError("Refusing to drop the profile picture columns: it would forget which pictures people chose.")
