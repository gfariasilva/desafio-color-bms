CREATE TABLE `expense_subcategories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`expense_category_id` integer NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`sort_order` integer NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`expense_category_id`) REFERENCES `expense_categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expense_subcategories_category_name_key_unique` ON `expense_subcategories` (`expense_category_id`,`name_key`);--> statement-breakpoint
ALTER TABLE `expenses` ADD `expense_subcategory_id` integer REFERENCES expense_subcategories(id);--> statement-breakpoint
CREATE INDEX `expenses_expense_subcategory_idx` ON `expenses` (`expense_subcategory_id`);