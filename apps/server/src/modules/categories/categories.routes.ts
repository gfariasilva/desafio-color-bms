import type { FastifyInstance } from "fastify";
import { systemClock, type Clock } from "../../clock";
import {
  CATEGORY_TEXTS,
  createExpenseCategoryInputSchema,
  createSaleCategoryInputSchema,
  createSupplierCategoryInputSchema,
  updateExpenseCategoryInputSchema,
  updateSaleCategoryInputSchema,
  updateSupplierCategoryInputSchema,
} from "@color-bms/core";
import type { DatabaseConnection } from "../../db/client";
import { registerOrderedListRoutes } from "../../http/ordered-list-routes";
import {
  createCategory,
  deleteCategory,
  listCategories,
  reorderCategories,
  updateCategory,
} from "./categories.repository";

/**
 * FR-14: /api/sale-categories (abas), /api/expense-categories and (FR-39)
 * /api/supplier-categories, with the same endpoints: GET (list), POST (create), PATCH /:id
 * (rename, activate; expense categories also group and supplier category), PUT /order,
 * DELETE /:id.
 */
export function registerCategoryRoutes(
  app: FastifyInstance,
  { db }: DatabaseConnection,
  now: Clock = systemClock,
): void {
  registerOrderedListRoutes(app, {
    url: "/api/sale-categories",
    key: "categories",
    notFound: CATEGORY_TEXTS.sale.notFound,
    createSchema: createSaleCategoryInputSchema,
    updateSchema: updateSaleCategoryInputSchema,
    repository: {
      list: (active) => listCategories(db, "sale", active),
      create: (input) => createCategory(db, "sale", input, now()),
      update: (id, changes) => updateCategory(db, "sale", id, changes, now()),
      reorder: (ids) => reorderCategories(db, "sale", ids, now()),
      remove: (id) => deleteCategory(db, "sale", id, now()),
    },
  });

  registerOrderedListRoutes(app, {
    url: "/api/expense-categories",
    key: "categories",
    notFound: CATEGORY_TEXTS.expense.notFound,
    createSchema: createExpenseCategoryInputSchema,
    updateSchema: updateExpenseCategoryInputSchema,
    repository: {
      list: (active) => listCategories(db, "expense", active),
      create: (input) => createCategory(db, "expense", input, now()),
      update: (id, changes) => updateCategory(db, "expense", id, changes, now()),
      reorder: (ids) => reorderCategories(db, "expense", ids, now()),
      remove: (id) => deleteCategory(db, "expense", id, now()),
    },
  });

  registerOrderedListRoutes(app, {
    url: "/api/supplier-categories",
    key: "categories",
    notFound: CATEGORY_TEXTS.supplier_category.notFound,
    createSchema: createSupplierCategoryInputSchema,
    updateSchema: updateSupplierCategoryInputSchema,
    repository: {
      list: (active) => listCategories(db, "supplier_category", active),
      create: (input) => createCategory(db, "supplier_category", input, now()),
      update: (id, changes) => updateCategory(db, "supplier_category", id, changes, now()),
      reorder: (ids) => reorderCategories(db, "supplier_category", ids, now()),
      remove: (id) => deleteCategory(db, "supplier_category", id, now()),
    },
  });
}
