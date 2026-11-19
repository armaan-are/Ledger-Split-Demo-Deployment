"""Week 2: authorized expense CRUD, first dashboard, groups and initial equal splits.

Authentication is provided through a dependency imported at router registration in main.
All monetary arithmetic uses integer cents, and all expense access is membership-scoped.
"""
from collections import defaultdict
from datetime import date
from typing import Callable

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from .database import get_db
from .models import Expense, Group, Membership, Split, User
from .schemas import (AddMemberInput, CategoryTotal, DashboardOutput, ExpenseInput,
                      ExpenseOutput, GroupInput, GroupOutput, SplitOutput, UserOutput)


def create_router(current_user: Callable) -> APIRouter:
    router = APIRouter(prefix='/api', tags=['Week 2: expenses, dashboard and groups'])

    def membership_ids(db: Session, group_id: int) -> list[int]:
        return sorted(db.scalars(select(Membership.user_id).where(Membership.group_id == group_id)).all())

    def require_member(db: Session, group_id: int, user_id: int) -> None:
        if not db.get(Membership, (group_id, user_id)):
            # 404 avoids disclosing private groups to strangers.
            raise HTTPException(status.HTTP_404_NOT_FOUND, detail='Group not found')

    def get_visible_expense(db: Session, expense_id: int, user_id: int) -> Expense:
        expense = db.scalar(select(Expense).options(selectinload(Expense.splits)).where(Expense.id == expense_id))
        if not expense or (expense.group_id is None and expense.paid_by != user_id):
            raise HTTPException(404, detail='Expense not found')
        if expense.group_id is not None:
            require_member(db, expense.group_id, user_id)
        return expense

    def output(expense: Expense) -> ExpenseOutput:
        return ExpenseOutput(id=expense.id, paid_by=expense.paid_by, group_id=expense.group_id,
                             amount_cents=expense.amount_cents, date=expense.date,
                             category=expense.category, note=expense.note,
                             splits=[SplitOutput(user_id=s.user_id, share_cents=s.share_cents)
                                     for s in sorted(expense.splits, key=lambda x: x.user_id)])

    def apply_fields(db: Session, expense: Expense, data: ExpenseInput) -> None:
        if data.group_id is not None:
            require_member(db, data.group_id, expense.paid_by)
        expense.amount_cents = data.amount_cents
        expense.date = data.date
        expense.category = data.category.strip()
        expense.note = data.note.strip()
        expense.group_id = data.group_id
        if not expense.category:
            raise HTTPException(422, detail='Category cannot be blank')
        # Week 2 supports only equal splits across current group members.
        # When editing, replace previous splits as a single transaction.
        expense.splits.clear()
        if data.group_id is not None:
            ids = membership_ids(db, data.group_id)
            if not ids:
                raise HTTPException(422, detail='Group has no members')
            base, leftover = divmod(data.amount_cents, len(ids))
            expense.splits = [Split(user_id=member_id, share_cents=base + (i < leftover))
                              for i, member_id in enumerate(ids)]

    @router.post('/expenses', response_model=ExpenseOutput, status_code=201)
    def create_expense(data: ExpenseInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
        expense = Expense(paid_by=user.id, amount_cents=data.amount_cents,
                          date=data.date, category=data.category, note=data.note)
        apply_fields(db, expense, data)
        db.add(expense)
        db.commit()
        db.refresh(expense)
        return output(get_visible_expense(db, expense.id, user.id))

    @router.get('/expenses', response_model=list[ExpenseOutput])
    def list_expenses(user: User = Depends(current_user), db: Session = Depends(get_db)):
        # Restrict group expenses to authenticated memberships; personal expense to payer.
        groups = select(Membership.group_id).where(Membership.user_id == user.id)
        stmt = (select(Expense).options(selectinload(Expense.splits))
                .where(((Expense.group_id.is_(None)) & (Expense.paid_by == user.id)) |
                       (Expense.group_id.in_(groups)))
                .order_by(Expense.date.desc(), Expense.id.desc()))
        return [output(e) for e in db.scalars(stmt).all()]

    @router.get('/expenses/{expense_id}', response_model=ExpenseOutput)
    def read_expense(expense_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
        return output(get_visible_expense(db, expense_id, user.id))

    @router.put('/expenses/{expense_id}', response_model=ExpenseOutput)
    def update_expense(expense_id: int, data: ExpenseInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
        expense = get_visible_expense(db, expense_id, user.id)
        if expense.paid_by != user.id:
            raise HTTPException(403, detail='Only the payer can edit an expense')
        # Avoid autoflush while replacing splits, and ensure old rows are removed
        # before new rows with the same unique (expense_id,user_id) are inserted.
        expense.splits.clear()
        db.flush()
        apply_fields(db, expense, data)
        db.commit()
        return output(get_visible_expense(db, expense.id, user.id))

    @router.delete('/expenses/{expense_id}', status_code=204)
    def delete_expense(expense_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
        expense = get_visible_expense(db, expense_id, user.id)
        if expense.paid_by != user.id:
            raise HTTPException(403, detail='Only the payer can delete an expense')
        db.delete(expense)
        db.commit()

    @router.post('/groups', response_model=GroupOutput, status_code=201)
    def create_group(data: GroupInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
        if not data.name.strip():
            raise HTTPException(422, detail='Group name cannot be blank')
        group = Group(name=data.name.strip(), owner_id=user.id)
        db.add(group)
        db.flush()
        db.add(Membership(group_id=group.id, user_id=user.id))
        db.commit()
        return GroupOutput(id=group.id, name=group.name, owner_id=group.owner_id,
                           members=[UserOutput.model_validate(user)])

    def group_output(db: Session, group: Group) -> GroupOutput:
        members = db.scalars(select(User).join(Membership, Membership.user_id == User.id)
                              .where(Membership.group_id == group.id).order_by(User.id)).all()
        return GroupOutput(id=group.id, name=group.name, owner_id=group.owner_id,
                           members=[UserOutput.model_validate(m) for m in members])

    @router.get('/groups', response_model=list[GroupOutput])
    def list_groups(user: User = Depends(current_user), db: Session = Depends(get_db)):
        stmt = select(Group).join(Membership).where(Membership.user_id == user.id).order_by(Group.id.desc())
        return [group_output(db, group) for group in db.scalars(stmt).all()]

    @router.get('/groups/{group_id}', response_model=GroupOutput)
    def read_group(group_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
        require_member(db, group_id, user.id)
        return group_output(db, db.get(Group, group_id))

    @router.post('/groups/{group_id}/members', response_model=GroupOutput)
    def add_member(group_id: int, data: AddMemberInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
        require_member(db, group_id, user.id)
        group = db.get(Group, group_id)
        if group.owner_id != user.id:
            raise HTTPException(403, detail='Only the group owner can add members')
        member = db.scalar(select(User).where(User.email == str(data.email).lower()))
        if not member:
            raise HTTPException(404, detail='User must register before joining')
        if db.get(Membership, (group_id, member.id)):
            raise HTTPException(409, detail='User already belongs to the group')
        db.add(Membership(group_id=group_id, user_id=member.id))
        db.commit()
        return group_output(db, group)

    @router.get('/dashboard', response_model=DashboardOutput)
    def dashboard(month: str | None = Query(default=None, pattern=r'^\d{4}-\d{2}$'),
                  user: User = Depends(current_user), db: Session = Depends(get_db)):
        selected = month or date.today().strftime('%Y-%m')
        try:
            year, mo = map(int, selected.split('-'))
            start = date(year, mo, 1)
            end = date(year + (mo == 12), mo % 12 + 1, 1)
        except ValueError:
            raise HTTPException(422, detail='Invalid month')
        all_groups = membership_ids_for_user(db, user.id)
        stmt = select(Expense).options(selectinload(Expense.splits)).where(
            Expense.date >= start, Expense.date < end,
            ((Expense.group_id.is_(None)) & (Expense.paid_by == user.id)) |
            (Expense.group_id.in_(all_groups)))
        expenses = db.scalars(stmt).all()
        categories = defaultdict(int)
        personal, shared = 0, 0
        for e in expenses:
            if e.group_id is None:
                amount = e.amount_cents
                personal += amount
            else:
                amount = sum(s.share_cents for s in e.splits if s.user_id == user.id)
                shared += amount
            categories[e.category] += amount
        return DashboardOutput(month=selected, personal_spend_cents=personal,
                               shared_spend_cents=shared, expense_count=len(expenses),
                               group_count=len(all_groups), categories=[CategoryTotal(category=c, amount_cents=a)
                                                                         for c, a in sorted(categories.items())])

    return router


def membership_ids_for_user(db: Session, user_id: int) -> list[int]:
    return list(db.scalars(select(Membership.group_id).where(Membership.user_id == user_id)).all())
