-- RN-12 (version 1.1, CR-001): "Limpeza" under "Despesas gerais (loja)".
-- Found by its name_key (= categoryNameKey, checked by test/expense-subcategories.test.ts) and
-- only in the Geral group. If the owner renamed or deleted that category, nothing is inserted.
-- Seeded by a migration so it runs once: a deleted "Limpeza" never comes back.
INSERT INTO `expense_subcategories` (`expense_category_id`, `name`, `name_key`, `sort_order`, `active`)
SELECT `id`, 'Limpeza', 'limpeza', 1, 1
FROM `expense_categories`
WHERE `name_key` = 'despesas gerais (loja)' AND `category_group` = 'general';
