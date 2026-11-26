"""add webhooks, webhook_logs tables

Revision ID: 002_add_webhooks_stats
Revises: 001_initial_with_users
Create Date: 2025-05-26
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '002_add_webhooks_stats'
down_revision = '001_initial_with_users'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('webhooks',
        sa.Column('id',         sa.Integer(),     primary_key=True),
        sa.Column('name',       sa.String(200),   nullable=False),
        sa.Column('url',        sa.String(1000),  nullable=False),
        sa.Column('secret',     sa.String(200),   nullable=True),
        sa.Column('events',     postgresql.JSON(astext_type=sa.Text()), nullable=False, server_default='[]'),
        sa.Column('is_active',  sa.Boolean(),     nullable=False, server_default='true'),
        sa.Column('agency_id',  sa.Integer(),     nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['agency_id'], ['agencies.id'], ondelete='CASCADE'),
    )
    op.create_index('ix_webhooks_id', 'webhooks', ['id'])

    op.create_table('webhook_logs',
        sa.Column('id',          sa.Integer(),    primary_key=True),
        sa.Column('webhook_id',  sa.Integer(),    nullable=False),
        sa.Column('event',       sa.String(100),  nullable=False),
        sa.Column('payload',     postgresql.JSON(astext_type=sa.Text()), nullable=True),
        sa.Column('status_code', sa.Integer(),    nullable=True),
        sa.Column('response',    sa.Text(),        nullable=True),
        sa.Column('success',     sa.Boolean(),    nullable=False, server_default='false'),
        sa.Column('duration_ms', sa.Integer(),    nullable=True),
        sa.Column('created_at',  sa.DateTime(timezone=True), server_default=sa.text('now()')),
        sa.ForeignKeyConstraint(['webhook_id'], ['webhooks.id'], ondelete='CASCADE'),
    )
    op.create_index('ix_webhook_logs_id', 'webhook_logs', ['id'])


def downgrade() -> None:
    op.drop_table('webhook_logs')
    op.drop_table('webhooks')
