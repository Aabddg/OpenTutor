"""Add learning_gaps table for chat-derived review items.

Revision ID: 20260704_0024
Revises: b8dc85d1df33
Create Date: 2026-07-04
"""

from alembic import op
import sqlalchemy as sa


revision = "20260704_0024"
down_revision = "b8dc85d1df33"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "learning_gaps" in inspector.get_table_names():
        return

    op.create_table(
        "learning_gaps",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("course_id", sa.String(36), sa.ForeignKey("courses.id", ondelete="CASCADE"), nullable=False),
        sa.Column(
            "source_message_id",
            sa.String(36),
            sa.ForeignKey("chat_message_logs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "content_node_id",
            sa.String(36),
            sa.ForeignKey("course_content_tree.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("user_question", sa.Text(), nullable=False),
        sa.Column("gap_summary", sa.Text(), nullable=False),
        sa.Column("answer_anchor", sa.Text(), nullable=False),
        sa.Column("review_mode", sa.String(20), nullable=False, server_default="flashcard"),
        sa.Column("gap_type", sa.String(30), nullable=False, server_default="conceptual"),
        sa.Column("confidence", sa.Float(), nullable=False, server_default="0.5"),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("review_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("mastery_score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("next_review_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ease_factor", sa.Float(), nullable=False, server_default="2.5"),
        sa.Column("interval_days", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fsrs_difficulty", sa.Float(), nullable=False, server_default="5"),
        sa.Column("fsrs_stability", sa.Float(), nullable=False, server_default="0"),
        sa.Column("fsrs_reps", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fsrs_lapses", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fsrs_state", sa.String(20), nullable=False, server_default="new"),
        sa.Column("last_reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_learning_gaps_user_id", "learning_gaps", ["user_id"])
    op.create_index("ix_learning_gaps_course_id", "learning_gaps", ["course_id"])
    op.create_index(
        "ix_learning_gaps_user_course_status",
        "learning_gaps",
        ["user_id", "course_id", "status"],
    )
    op.create_index("ix_learning_gaps_next_review", "learning_gaps", ["user_id", "next_review_at"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "learning_gaps" not in inspector.get_table_names():
        return
    op.drop_index("ix_learning_gaps_next_review", table_name="learning_gaps")
    op.drop_index("ix_learning_gaps_user_course_status", table_name="learning_gaps")
    op.drop_index("ix_learning_gaps_course_id", table_name="learning_gaps")
    op.drop_index("ix_learning_gaps_user_id", table_name="learning_gaps")
    op.drop_table("learning_gaps")
