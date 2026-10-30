"""product languages: translated names and descriptions of products

Revision ID: a2c5e8f1b3d7
Revises: 7f3e2a91c4d0
Create Date: 2026-10-30 23:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a2c5e8f1b3d7'
down_revision: Union[str, Sequence[str], None] = '7f3e2a91c4d0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('products') as batch:
        batch.add_column(sa.Column('texts', sa.JSON(), server_default='{}', nullable=False))


def downgrade() -> None:
    with op.batch_alter_table('products') as batch:
        batch.drop_column('texts')
