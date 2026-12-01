CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    owner_id INTEGER NOT NULL REFERENCES users(id)
);

CREATE TABLE memberships (
    group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, user_id)
);
CREATE INDEX memberships_by_user ON memberships(user_id, group_id);

CREATE TABLE expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    paid_by INTEGER NOT NULL REFERENCES users(id),
    group_id INTEGER REFERENCES groups(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    date TEXT NOT NULL,
    category TEXT NOT NULL,
    note TEXT NOT NULL
);
CREATE INDEX expenses_by_payer_date ON expenses(paid_by, date);
CREATE INDEX expenses_by_group_date ON expenses(group_id, date);

CREATE TABLE splits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    share_cents INTEGER NOT NULL CHECK (share_cents >= 0),
    UNIQUE (expense_id, user_id)
);

CREATE TABLE payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id INTEGER NOT NULL REFERENCES groups(id),
    from_user INTEGER NOT NULL REFERENCES users(id),
    to_user INTEGER NOT NULL REFERENCES users(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    CHECK (from_user <> to_user)
);

CREATE TABLE budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES users(id),
    category TEXT NOT NULL,
    monthly_limit INTEGER NOT NULL CHECK (monthly_limit > 0),
    UNIQUE (owner_id, category)
);

CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_expiry ON sessions(expires_at);

CREATE TRIGGER groups_add_owner
AFTER INSERT ON groups
BEGIN
    INSERT INTO memberships (group_id, user_id) VALUES (NEW.id, NEW.owner_id);
END;

-- The split writes share the expense's transaction. Membership changes leave
-- existing splits alone until the payer edits that expense.
CREATE TRIGGER expenses_create_splits
AFTER INSERT ON expenses
WHEN NEW.group_id IS NOT NULL
BEGIN
    INSERT INTO splits (expense_id, user_id, share_cents)
    SELECT NEW.id, user_id,
        NEW.amount_cents / COUNT(*) OVER () +
        (ROW_NUMBER() OVER (ORDER BY user_id) <= NEW.amount_cents % COUNT(*) OVER ())
    FROM memberships WHERE group_id = NEW.group_id;
END;

CREATE TRIGGER expenses_replace_splits
AFTER UPDATE ON expenses
BEGIN
    DELETE FROM splits WHERE expense_id = NEW.id;
    INSERT INTO splits (expense_id, user_id, share_cents)
    SELECT NEW.id, user_id,
        NEW.amount_cents / COUNT(*) OVER () +
        (ROW_NUMBER() OVER (ORDER BY user_id) <= NEW.amount_cents % COUNT(*) OVER ())
    FROM memberships WHERE group_id = NEW.group_id;
END;
