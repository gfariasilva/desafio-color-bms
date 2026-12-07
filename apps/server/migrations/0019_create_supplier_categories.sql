CREATE TABLE `supplier_categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`sort_order` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_categories_name_key_unique` ON `supplier_categories` (`name_key`);--> statement-breakpoint
ALTER TABLE `expense_categories` ADD `supplier_category_id` integer REFERENCES supplier_categories(id);--> statement-breakpoint
CREATE INDEX `expense_categories_supplier_category_idx` ON `expense_categories` (`supplier_category_id`);