"""add playlist_view_logs table

Revision ID: 003_add_playlist_view_logs
Revises: 002_add_webhooks_stats
Create Date: 2025-05-27
"""
from alembic import op
import sqlalchemy as sa

revision     = '003_add_playlist_view_logs'
down_revision = '002_add_webhooks_stats'
branch_labels = None
depends_on    = None


def upgrade() -> None:
    op.create_table(
        'playlist_view_logs',
        sa.Column('id',            sa.Integer(),      primary_key=True),
        sa.Column('playlist_slug', sa.String(300),    nullable=False),
        sa.Column('playlist_name', sa.String(300),    nullable=True),
        sa.Column('media_id',      sa.Integer(),      nullable=True),
        sa.Column('media_name',    sa.String(500),    nullable=True),
        sa.Column('media_type',    sa.String(20),     nullable=True),
        sa.Column('duration_secs', sa.Numeric(10, 2), nullable=True),
        sa.Column('device_id',     sa.String(200),    nullable=True),
        sa.Column('viewed_at',     sa.DateTime(timezone=True),
                  nullable=False, server_default=sa.text('now()')),
    )
    op.create_index('ix_pvl_id',   'playlist_view_logs', ['id'])
    op.create_index('ix_pvl_slug', 'playlist_view_logs', ['playlist_slug'])
    op.create_index('ix_pvl_date', 'playlist_view_logs', ['viewed_at'])


def downgrade() -> None:
    op.drop_table('playlist_view_logs')
