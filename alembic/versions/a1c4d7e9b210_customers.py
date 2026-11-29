"""customers table (borrower-facing accounts)

Revision ID: a1c4d7e9b210
Revises: 0cfb3627b26f
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "a1c4d7e9b210"
down_revision: Union[str, Sequence[str], None] = "0cfb3627b26f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "customers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("mobile", sa.String(10), nullable=False),
        sa.Column("password_hash", sa.String(256), nullable=False),
        sa.Column("full_name", sa.String(200), nullable=False),
        sa.Column("applicant_type", sa.String(32), nullable=False),
        sa.Column("profile", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("credit_data", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("applicant_id", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_customers_mobile", "customers", ["mobile"], unique=True)
    op.create_index("ix_customers_applicant_id", "customers", ["applicant_id"])


def downgrade() -> None:
    op.drop_index("ix_customers_applicant_id", table_name="customers")
    op.drop_index("ix_customers_mobile", table_name="customers")
    op.drop_table("customers")
