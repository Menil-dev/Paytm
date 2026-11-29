"""credit marketplace: listings and pledges

Revision ID: b7e2f1a9c344
Revises: a1c4d7e9b210
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "b7e2f1a9c344"
down_revision: Union[str, Sequence[str], None] = "a1c4d7e9b210"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "market_listings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("application_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("applications.id"), nullable=False, unique=True),
        sa.Column("owner_customer_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("applicant_id", sa.String(64), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("alias", sa.String(120), nullable=False),
        sa.Column("purpose", sa.String(64), nullable=True),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("interest_rate", sa.Numeric(6, 2), nullable=False),
        sa.Column("tenure_months", sa.Integer, nullable=False),
        sa.Column("risk_grade", sa.String(8), nullable=False),
        sa.Column("score", sa.Integer, nullable=True),
        sa.Column("points", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("fraud_screen", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("funded_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_market_listings_owner_customer_id", "market_listings", ["owner_customer_id"])
    op.create_index("ix_market_listings_applicant_id", "market_listings", ["applicant_id"])
    op.create_table(
        "market_pledges",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("listing_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("market_listings.id"), nullable=False),
        sa.Column("investor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_market_pledges_listing_id", "market_pledges", ["listing_id"])
    op.create_index("ix_market_pledges_investor_id", "market_pledges", ["investor_id"])


def downgrade() -> None:
    op.drop_table("market_pledges")
    op.drop_table("market_listings")
