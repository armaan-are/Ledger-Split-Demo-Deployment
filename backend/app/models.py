"""Week 1 schema for all five planned LedgerSplit MVP features.

Monetary amounts are stored as integer cents. An expense is either personal
(group_id is null) or belongs to a group. Week 2+ implements business rules.
"""
from datetime import date, datetime, timezone
from sqlalchemy import (
    CheckConstraint, Date, DateTime, ForeignKey, Integer, String, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Group(Base):
    __tablename__ = "groups"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)


class Membership(Base):
    __tablename__ = "memberships"
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)


class Expense(Base):
    __tablename__ = "expenses"
    id: Mapped[int] = mapped_column(primary_key=True)
    paid_by: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    group_id: Mapped[int | None] = mapped_column(ForeignKey("groups.id"), nullable=True)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    note: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    splits: Mapped[list["Split"]] = relationship(back_populates="expense", cascade="all, delete-orphan", passive_deletes=True)
    __table_args__ = (CheckConstraint("amount_cents > 0", name="expense_amount_positive"),)


class Split(Base):
    __tablename__ = "splits"
    id: Mapped[int] = mapped_column(primary_key=True)
    expense_id: Mapped[int] = mapped_column(ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    share_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    expense: Mapped[Expense] = relationship(back_populates="splits")
    __table_args__ = (
        CheckConstraint("share_cents >= 0", name="split_share_nonnegative"),
        UniqueConstraint("expense_id", "user_id", name="split_expense_user_unique"),
    )


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id"), nullable=False)
    from_user: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    to_user: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    __table_args__ = (
        CheckConstraint("amount_cents > 0", name="payment_amount_positive"),
        CheckConstraint("from_user != to_user", name="payment_users_different"),
    )


class Budget(Base):
    __tablename__ = "budgets"
    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    category: Mapped[str] = mapped_column(String(60), nullable=False)
    monthly_limit: Mapped[int] = mapped_column(Integer, nullable=False)  # cents; proposal field name retained
    __table_args__ = (
        CheckConstraint("monthly_limit > 0", name="budget_limit_positive"),
        UniqueConstraint("owner_id", "category", name="budget_owner_category_unique"),
    )
