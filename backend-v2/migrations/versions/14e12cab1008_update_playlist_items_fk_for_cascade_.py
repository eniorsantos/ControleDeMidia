"""update_playlist_items_fk_for_cascade_delete

Revision ID: 14e12cab1008
Revises: b74e26eecfbe
Create Date: 2026-12-02 18:03:14.339483

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '14e12cab1008'
down_revision: Union[str, None] = 'b74e26eecfbe'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # SQLite requires table recreation for FK changes
    # Recreate playlist_items table with proper FK constraint (ON DELETE CASCADE, NOT NULL)
    op.execute('''
    CREATE TABLE playlist_items_new (
        id INTEGER NOT NULL,
        playlist_id INTEGER NOT NULL,
        media_file_id INTEGER NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        display_seconds INTEGER,
        note VARCHAR(500),
        created_at DATETIME DEFAULT (CURRENT_TIMESTAMP),
        updated_at DATETIME,
        PRIMARY KEY (id),
        FOREIGN KEY(playlist_id) REFERENCES playlists (id) ON DELETE CASCADE,
        FOREIGN KEY(media_file_id) REFERENCES media_files (id) ON DELETE CASCADE,
        UNIQUE (playlist_id, position)
    )
    ''')
    op.execute('''
    INSERT INTO playlist_items_new
    SELECT id, playlist_id, media_file_id, position, display_seconds, note, created_at, updated_at
    FROM playlist_items
    ''')
    op.execute('DROP TABLE playlist_items')
    op.execute('ALTER TABLE playlist_items_new RENAME TO playlist_items')
    op.execute('CREATE INDEX ix_playlist_items_id ON playlist_items (id)')
    op.execute('CREATE INDEX ix_playlist_items_playlist_id ON playlist_items (playlist_id)')
    op.execute('CREATE INDEX ix_playlist_items_media_file_id ON playlist_items (media_file_id)')


def downgrade() -> None:
    # Revert: recreate table with old FK (if different)
    op.execute('''
    CREATE TABLE playlist_items_old (
        id INTEGER NOT NULL,
        playlist_id INTEGER NOT NULL,
        media_file_id INTEGER NOT NULL,
        position INTEGER NOT NULL DEFAULT 0,
        display_seconds INTEGER,
        note VARCHAR(500),
        created_at DATETIME DEFAULT (CURRENT_TIMESTAMP),
        updated_at DATETIME,
        PRIMARY KEY (id),
        FOREIGN KEY(playlist_id) REFERENCES playlists (id) ON DELETE CASCADE,
        FOREIGN KEY(media_file_id) REFERENCES media_files (id) ON DELETE SET NULL,
        UNIQUE (playlist_id, position)
    )
    ''')
    op.execute('''
    INSERT INTO playlist_items_old
    SELECT id, playlist_id, media_file_id, position, display_seconds, note, created_at, updated_at
    FROM playlist_items
    ''')
    op.execute('DROP TABLE playlist_items')
    op.execute('ALTER TABLE playlist_items_old RENAME TO playlist_items')
    op.execute('CREATE INDEX ix_playlist_items_id ON playlist_items (id)')
    op.execute('CREATE INDEX ix_playlist_items_playlist_id ON playlist_items (playlist_id)')
    op.execute('CREATE INDEX ix_playlist_items_media_file_id ON playlist_items (media_file_id)')