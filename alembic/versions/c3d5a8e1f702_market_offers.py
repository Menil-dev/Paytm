"""lender offers; per-pledge interest rate

Revision ID: c3d5a8e1f702
Revises: b7e2f1a9c344
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "c3d5a8e1f702"
down_revision: Union[str, Sequence[str], None] = "b7e2f1a9c344"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "market_offers",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("owner_customer_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("remaining", sa.Numeric(14, 2), nullable=False),
        sa.Column("interest_rate", sa.Numeric(6, 2), nullable=False),
        sa.Column("min_tenure_months", sa.Integer, nullable=False),
        sa.Column("max_tenure_months", sa.Integer, nullable=False),
        sa.Column("borrower_kind", sa.String(16), nullable=False),
        sa.Column("min_grade", sa.String(2), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_market_offers_owner_customer_id", "market_offers", ["owner_customer_id"])
    op.add_column("market_pledges", sa.Column("interest_rate", sa.Numeric(6, 2), nullable=True))
    op.add_column("market_pledges", sa.Column("offer_id", postgresql.UUID(as_uuid=True), nullable=True))


def downgrade() -> None:
    op.drop_column("market_pledges", "offer_id")
    op.drop_column("market_pledges", "interest_rate")
    op.drop_table("market_offers")
