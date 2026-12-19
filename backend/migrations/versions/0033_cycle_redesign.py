"""cycle tracking: goal, discreet mode, late-period answer, period flag, extra daily-log fields

Additive and guarded: five nullable or defaulted columns, each added only when missing. Nothing existing is changed or
removed. Downgrade refuses to run, because dropping these columns would delete what people logged.

Revision ID: 0033
Revises: 0032
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0033"
down_revision: Union[str, None] = "0032"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add(table: str, column: sa.Column) -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}
    if column.name not in existing:
        op.add_column(table, column)


def upgrade() -> None:
    # What she wants from the app: track, conceive or health. Optional.
    _add("cycle_settings", sa.Column("goal", sa.String(12), nullable=True))
    # Hides the word "period" on her dashboard tile and in the page title.
    _add("cycle_settings", sa.Column("discreet", sa.Boolean(), nullable=False, server_default=sa.false()))
    # What she answered when her period was 7 or more days late: missed, forgot, pregnant_possible.
    _add("cycle_settings", sa.Column("late_choice", sa.String(20), nullable=True))
    _add("cycle_settings", sa.Column("late_choice_for", sa.Date(), nullable=True))
    # On a period: the gap before it was not a real cycle (missed, forgot, illness, stress), so it never enters the average.
    _add("cycle_periods", sa.Column("gap_flag", sa.String(12), nullable=True))
    # Discharge, sex, sleep, energy and LH test of one day, as one small JSON object.
    _add("cycle_day_logs", sa.Column("extras", sa.JSON(), nullable=True))


def downgrade() -> None:
    raise RuntimeError("Refusing to drop columns that hold what people logged. Restore from a backup instead.")
