import type { FastifyInstance } from "fastify";
import {
  createExpenseSubcategoryInputSchema,
  EXPENSE_SUBCATEGORY_TEXTS,
  updateExpenseSubcategoryInputSchema,
} from "@color-bms/core";
import { systemClock, type Clock } from "../../clock";
import type { DatabaseConnection } from "../../db/client";
import { registerOrderedListRoutes } from "../../http/ordered-list-routes";
import {
  createExpenseSubcategory,
  deleteExpenseSubcategory,
  listExpenseSubcategories,
  reorderExpenseSubcategories,
  updateExpenseSubcategory,
} from "./expense-subcategories.repository";

/**
 * FR-38: /api/expense-subcategories, with the endpoints of every ordered list (FR-14):
 * GET (?active), POST { expenseCategoryId, name }, PATCH /:id { name?, active? },
 * PUT /order { ids } and DELETE /:id.
 */
export function registerExpenseSubcategoryRoutes(
  app: FastifyInstance,
  { db }: DatabaseConnection,
  now: Clock = systemClock,
): void {
  registerOrderedListRoutes(app, {
    url: "/api/expense-subcategories",
    key: "subcategories",
    notFound: EXPENSE_SUBCATEGORY_TEXTS.notFound,
    createSchema: createExpenseSubcategoryInputSchema,
    updateSchema: updateExpenseSubcategoryInputSchema,
    repository: {
      list: (active) => listExpenseSubcategories(db, active),
      create: (input) => createExpenseSubcategory(db, input, now()),
      update: (id, changes) => updateExpenseSubcategory(db, id, changes, now()),
      reorder: (ids) => reorderExpenseSubcategories(db, ids, now()),
      remove: (id) => deleteExpenseSubcategory(db, id, now()),
    },
  });
}
