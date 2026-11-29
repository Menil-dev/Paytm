"""insurance: plans, policies, installments, credit events

Revision ID: d4e6b9f2a813
Revises: c3d5a8e1f702
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "d4e6b9f2a813"
down_revision: Union[str, Sequence[str], None] = "c3d5a8e1f702"
branch_labels = None
depends_on = None

JSONB = postgresql.JSONB(astext_type=sa.Text())
UUID = postgresql.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "insurance_plans",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("insurer_id", UUID, nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("category", sa.String(24), nullable=False),
        sa.Column("description", sa.Text, nullable=False),
        sa.Column("monthly_premium", sa.Numeric(12, 2), nullable=False),
        sa.Column("cover_amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("term_months", sa.Integer, nullable=False),
        sa.Column("min_age", sa.Integer, nullable=False),
        sa.Column("max_age", sa.Integer, nullable=False),
        sa.Column("eligible", sa.String(16), nullable=False),
        sa.Column("min_score", sa.Integer, nullable=True),
        sa.Column("grace_days", sa.Integer, nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_insurance_plans_insurer_id", "insurance_plans", ["insurer_id"])
    op.create_table(
        "insurance_policies",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("plan_id", UUID, sa.ForeignKey("insurance_plans.id"), nullable=False),
        sa.Column("insurer_id", UUID, nullable=False),
        sa.Column("customer_id", UUID, nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("shared_data", JSONB, nullable=False),
        sa.Column("consent", JSONB, nullable=False),
        sa.Column("insurer_note", sa.Text, nullable=True),
        sa.Column("start_date", sa.Date, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
    )
    for col in ("plan_id", "insurer_id", "customer_id"):
        op.create_index(f"ix_insurance_policies_{col}", "insurance_policies", [col])
    op.create_table(
        "insurance_installments",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("policy_id", UUID, sa.ForeignKey("insurance_policies.id"), nullable=False),
        sa.Column("number", sa.Integer, nullable=False),
        sa.Column("due_date", sa.Date, nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("paid_on", sa.Date, nullable=True),
        sa.Column("paid_via", sa.String(16), nullable=True),
    )
    op.create_index("ix_insurance_installments_policy_id", "insurance_installments", ["policy_id"])
    op.create_table(
        "credit_events",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("customer_id", UUID, nullable=False),
        sa.Column("source_insurer_id", UUID, nullable=False),
        sa.Column("installment_id", UUID, sa.ForeignKey("insurance_installments.id"), nullable=False, unique=True),
        sa.Column("kind", sa.String(24), nullable=False),
        sa.Column("points", sa.Integer, nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("note", sa.Text, nullable=True),
        sa.Column("dispute_reason", sa.Text, nullable=True),
        sa.Column("resolution_note", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_credit_events_customer_id", "credit_events", ["customer_id"])
    op.create_index("ix_credit_events_source_insurer_id", "credit_events", ["source_insurer_id"])


def downgrade() -> None:
    op.drop_table("credit_events")
    op.drop_table("insurance_installments")
    op.drop_table("insurance_policies")
    op.drop_table("insurance_plans")
