from datetime import date
from sqlalchemy import inspect, select
from app.database import SessionLocal, engine
from app.models import Budget, Expense, Group, Membership, Payment, Split, User


def test_all_proposed_tables_created():
    assert {"users", "groups", "memberships", "expenses", "splits", "payments", "budgets"} <= set(inspect(engine).get_table_names())


def test_integer_cents_and_cascade_deletes():
    with SessionLocal() as db:
        sam = User(name="Sam", email="sam@example.com", password_hash="fake-test-only")
        jo = User(name="Jo", email="jo@example.com", password_hash="fake-test-only")
        db.add_all([sam, jo]); db.flush()
        group = Group(name="Apartment 4B", owner_id=sam.id)
        db.add(group); db.flush()
        db.add_all([Membership(group_id=group.id, user_id=sam.id), Membership(group_id=group.id, user_id=jo.id)])
        expense = Expense(paid_by=sam.id, group_id=group.id, amount_cents=8640, date=date(2026,11,12), category="Food", note="Groceries")
        expense.splits = [Split(user_id=sam.id, share_cents=4320), Split(user_id=jo.id, share_cents=4320)]
        db.add(expense)
        db.add(Budget(owner_id=sam.id, category="Food", monthly_limit=20000))
        db.add(Payment(group_id=group.id, from_user=jo.id, to_user=sam.id, amount_cents=4320))
        db.commit()
        assert db.scalar(select(Expense)).amount_cents == 8640
        assert len(db.scalars(select(Split)).all()) == 2
        db.delete(expense)
        db.commit()
        assert db.scalars(select(Split)).all() == []
