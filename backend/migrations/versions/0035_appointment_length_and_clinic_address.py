"""one appointment length per doctor, a gap between patients, and the clinic address

Additive and guarded (each column is added only when missing):
- doctor_profiles.appointment_minutes, NOT NULL, default 10: every existing doctor becomes 10 minutes when this runs.
  Their weekly windows keep their old per-window slot_minutes column untouched, but slots are now cut with the doctor's
  one value. Appointments already booked keep their own stored duration and are never changed.
- doctor_profiles.gap_minutes, NOT NULL, default 0.
- doctor_profiles.clinic_address, nullable text.
Downgrade refuses to run (it would forget each doctor's chosen length).

Revision ID: 0035
Revises: 0034
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0035"
down_revision: Union[str, None] = "0034"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add(table: str, column: sa.Column) -> None:
    existing = {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}
    if column.name not in existing:
        op.add_column(table, column)


def upgrade() -> None:
    _add("doctor_profiles", sa.Column("appointment_minutes", sa.Integer(), nullable=False, server_default="10"))
    _add("doctor_profiles", sa.Column("gap_minutes", sa.Integer(), nullable=False, server_default="0"))
    _add("doctor_profiles", sa.Column("clinic_address", sa.Text(), nullable=True))


def downgrade() -> None:
    raise RuntimeError("Refusing to drop the appointment length columns: it would forget each doctor's chosen length.")
