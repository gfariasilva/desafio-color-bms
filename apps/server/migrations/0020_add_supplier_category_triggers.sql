-- RN-18 as a last line of defence, like the RN-17 triggers: the repository already checks this
-- rule inside the write's transaction, with a pt-BR message. Only suppliers (the Fornecedores
-- de materiais group) have a supplier category.
CREATE TRIGGER `expense_categories_supplier_category_insert`
BEFORE INSERT ON `expense_categories`
WHEN NEW.`supplier_category_id` IS NOT NULL AND NEW.`category_group` <> 'suppliers'
BEGIN
  SELECT RAISE(ABORT, 'only suppliers have a supplier category');
END;
--> statement-breakpoint
CREATE TRIGGER `expense_categories_supplier_category_update`
BEFORE UPDATE OF `supplier_category_id`, `category_group` ON `expense_categories`
WHEN NEW.`supplier_category_id` IS NOT NULL AND NEW.`category_group` <> 'suppliers'
BEGIN
  SELECT RAISE(ABORT, 'only suppliers have a supplier category');
END;
