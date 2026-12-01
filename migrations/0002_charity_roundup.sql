-- Keep stored shares intact. Round up only when a split is created or recalculated.
DROP TRIGGER expenses_create_splits;
DROP TRIGGER expenses_replace_splits;

CREATE TRIGGER expenses_create_splits
AFTER INSERT ON expenses
WHEN NEW.group_id IS NOT NULL
BEGIN
    INSERT INTO splits (expense_id, user_id, share_cents)
    SELECT NEW.id, user_id,
        (NEW.amount_cents + COUNT(*) OVER () - 1) / COUNT(*) OVER ()
    FROM memberships WHERE group_id = NEW.group_id;
END;

CREATE TRIGGER expenses_replace_splits
AFTER UPDATE ON expenses
BEGIN
    DELETE FROM splits WHERE expense_id = NEW.id;
    INSERT INTO splits (expense_id, user_id, share_cents)
    SELECT NEW.id, user_id,
        (NEW.amount_cents + COUNT(*) OVER () - 1) / COUNT(*) OVER ()
    FROM memberships WHERE group_id = NEW.group_id;
END;
