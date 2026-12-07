-- RN-17 as a last line of defence, like the CHECKs of `expenses`: the repository already checks
-- these rules inside the write's transaction, with pt-BR messages.
-- 1. An expense's subcategory is always a subcategory of that expense's category.
CREATE TRIGGER `expenses_subcategory_of_category_insert`
BEFORE INSERT ON `expenses`
WHEN NEW.`expense_subcategory_id` IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM `expense_subcategories`
  WHERE `id` = NEW.`expense_subcategory_id` AND `expense_category_id` = NEW.`expense_category_id`
)
BEGIN
  SELECT RAISE(ABORT, 'expense subcategory is not of the expense category');
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_subcategory_of_category_update`
BEFORE UPDATE OF `expense_category_id`, `expense_subcategory_id` ON `expenses`
WHEN NEW.`expense_subcategory_id` IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM `expense_subcategories`
  WHERE `id` = NEW.`expense_subcategory_id` AND `expense_category_id` = NEW.`expense_category_id`
)
BEGIN
  SELECT RAISE(ABORT, 'expense subcategory is not of the expense category');
END;
--> statement-breakpoint
-- 2. A subcategory never changes category.
CREATE TRIGGER `expense_subcategories_category_fixed`
BEFORE UPDATE OF `expense_category_id` ON `expense_subcategories`
WHEN NEW.`expense_category_id` <> OLD.`expense_category_id`
BEGIN
  SELECT RAISE(ABORT, 'an expense subcategory never changes category');
END;
