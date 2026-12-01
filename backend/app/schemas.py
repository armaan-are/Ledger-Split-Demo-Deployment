from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginInput(BaseModel):
    # Plain string so demo mode can accept bare usernames; a non-email simply
    # matches no account when demo mode is off.
    email: str = Field(min_length=1, max_length=255)
    password: str = Field(default="", max_length=128)


class UserOutput(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    email: EmailStr


class MessageOutput(BaseModel):
    message: str

from datetime import date


class ExpenseInput(BaseModel):
    amount_cents: int = Field(gt=0, le=100_000_000)
    date: date
    category: str = Field(min_length=1, max_length=60)
    note: str = Field(default='', max_length=500)
    group_id: int | None = None


class ExpenseOutput(BaseModel):
    id: int
    paid_by: int
    group_id: int | None
    amount_cents: int
    date: date
    category: str
    note: str
    splits: list['SplitOutput'] = []


class SplitOutput(BaseModel):
    user_id: int
    share_cents: int


class GroupInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class AddMemberInput(BaseModel):
    email: EmailStr


class GroupOutput(BaseModel):
    id: int
    name: str
    owner_id: int
    members: list[UserOutput]


class CategoryTotal(BaseModel):
    category: str
    amount_cents: int


class DashboardOutput(BaseModel):
    month: str
    personal_spend_cents: int
    shared_spend_cents: int
    expense_count: int
    group_count: int
    categories: list[CategoryTotal]
