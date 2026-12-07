import { and, asc, count, eq, gt, max, sql } from "drizzle-orm";
import {
  canDeleteCategory,
  CATEGORY_IN_USE_CODE,
  CATEGORY_ORDER_STALE_MESSAGE,
  categoryNameKey,
  EXPENSE_SUBCATEGORY_TEXTS,
  type AuditValues,
  type CreateExpenseSubcategoryInput,
  type ExpenseSubcategory,
  type UpdateExpenseSubcategoryInput,
} from "@color-bms/core";
import type { AppDatabase, AppTransaction } from "../../db/client";
import { expenseCategories, expenses, expenseSubcategories } from "../../db/schema";
import { BusinessError } from "../../http/route-helpers";
import { recordAudit } from "../audit/audit.repository";

/**
 * FR-38 / RN-17: expense subcategories, with the FR-14 list rules: create, rename,
 * deactivate/reactivate, reorder, and delete only if never used. Only Geral categories have
 * them, a subcategory never changes category, and its name is unique inside its category.
 *
 * The order is one 1..n sequence across all subcategories (like the expense categories across
 * both groups); each category shows its own in that order.
 * Every write and its audit row (FR-18, entity "expense_subcategory") run in one transaction.
 */

type Tx = AppTransaction;
type Row = typeof expenseSubcategories.$inferSelect;

function toSubcategory(row: Row): ExpenseSubcategory {
  return {
    id: row.id,
    expenseCategoryId: row.expenseCategoryId,
    name: row.name,
    order: row.sortOrder,
    active: row.active,
  };
}

/** The record as stored in the audit log (FR-18): its category by name, not by id. */
function auditSnapshot(tx: Tx, row: Row): AuditValues {
  const category = tx
    .select({ name: expenseCategories.name })
    .from(expenseCategories)
    .where(eq(expenseCategories.id, row.expenseCategoryId))
    .get();
  return {
    expenseCategory: category?.name ?? null,
    name: row.name,
    order: row.sortOrder,
    active: row.active,
  };
}

function selectAll(db: AppDatabase | Tx): Row[] {
  return db
    .select()
    .from(expenseSubcategories)
    .orderBy(asc(expenseSubcategories.sortOrder), asc(expenseSubcategories.id))
    .all();
}

function findOne(tx: Tx, id: number): Row {
  const row = tx.select().from(expenseSubcategories).where(eq(expenseSubcategories.id, id)).get();
  if (!row) throw new BusinessError(404, EXPENSE_SUBCATEGORY_TEXTS.notFound);
  return row;
}

/** FR-38: blocks a name already used by another subcategory of the same category. */
function assertNameIsFree(tx: Tx, expenseCategoryId: number, nameKey: string, exceptId?: number) {
  const other = tx
    .select({ id: expenseSubcategories.id })
    .from(expenseSubcategories)
    .where(
      and(
        eq(expenseSubcategories.expenseCategoryId, expenseCategoryId),
        eq(expenseSubcategories.nameKey, nameKey),
      ),
    )
    .get();
  if (other && other.id !== exceptId) {
    throw new BusinessError(409, EXPENSE_SUBCATEGORY_TEXTS.duplicate);
  }
}

/** FR-38: the list in display order; `active` filters it as for the categories (FR-14). */
export function listExpenseSubcategories(
  db: AppDatabase | Tx,
  active?: boolean,
): ExpenseSubcategory[] {
  return selectAll(db)
    .filter((row) => active === undefined || row.active === active)
    .map(toSubcategory);
}

/**
 * FR-38: true when the category has any subcategory, active or not. Such a category cannot
 * move to the Fornecedores de materiais group (RN-17: only Geral categories have them).
 */
export function categoryHasSubcategories(tx: Tx, expenseCategoryId: number): boolean {
  const found = tx
    .select({ value: count() })
    .from(expenseSubcategories)
    .where(eq(expenseSubcategories.expenseCategoryId, expenseCategoryId))
    .get();
  return (found?.value ?? 0) > 0;
}

/** FR-38: creates an active subcategory of a Geral category, at the end of the list. */
export function createExpenseSubcategory(
  db: AppDatabase,
  input: CreateExpenseSubcategoryInput,
  now: Date,
): ExpenseSubcategory {
  return db.transaction((tx) => {
    const category = tx
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.id, input.expenseCategoryId))
      .get();
    if (!category) throw new BusinessError(404, EXPENSE_SUBCATEGORY_TEXTS.categoryNotFound);
    // RN-17 / A-23: Fornecedores de materiais categories have no subcategories.
    if (category.group !== "general") {
      throw new BusinessError(409, EXPENSE_SUBCATEGORY_TEXTS.onlyGeneral);
    }
    const nameKey = categoryNameKey(input.name);
    assertNameIsFree(tx, category.id, nameKey);

    const last = tx
      .select({ value: max(expenseSubcategories.sortOrder) })
      .from(expenseSubcategories)
      .get();
    const row = tx
      .insert(expenseSubcategories)
      .values({
        expenseCategoryId: category.id,
        name: input.name,
        nameKey,
        sortOrder: (last?.value ?? 0) + 1,
        active: true,
      })
      .returning()
      .get();
    recordAudit(
      tx,
      {
        entity: "expense_subcategory",
        entityId: row.id,
        action: "create",
        after: auditSnapshot(tx, row),
      },
      now,
    );
    return toSubcategory(row);
  });
}

/**
 * FR-38: renames and/or deactivates/reactivates. The category never changes (RN-17): the
 * input has no such field. Only real changes are audited; no change, no audit row.
 */
export function updateExpenseSubcategory(
  db: AppDatabase,
  id: number,
  changes: UpdateExpenseSubcategoryInput,
  now: Date,
): ExpenseSubcategory {
  return db.transaction((tx) => {
    const current = findOne(tx, id);
    const set: Partial<Row> = {};
    const before: AuditValues = {};
    const after: AuditValues = {};

    if (changes.name !== undefined && changes.name !== current.name) {
      const nameKey = categoryNameKey(changes.name);
      assertNameIsFree(tx, current.expenseCategoryId, nameKey, id);
      set.name = changes.name;
      set.nameKey = nameKey;
      before.name = current.name;
      after.name = changes.name;
    }
    if (changes.active !== undefined && changes.active !== current.active) {
      set.active = changes.active;
      before.active = current.active;
      after.active = changes.active;
    }
    if (Object.keys(set).length === 0) return toSubcategory(current);

    tx.update(expenseSubcategories).set(set).where(eq(expenseSubcategories.id, id)).run();
    recordAudit(
      tx,
      { entity: "expense_subcategory", entityId: id, action: "update", before, after },
      now,
    );
    return toSubcategory({ ...current, ...set });
  });
}

/**
 * FR-38 (as FR-14): sets the display order. `ids` must list every subcategory exactly once;
 * otherwise the list changed since the page loaded. Each one that moved gets an audit row.
 */
export function reorderExpenseSubcategories(
  db: AppDatabase,
  ids: number[],
  now: Date,
): ExpenseSubcategory[] {
  db.transaction((tx) => {
    const rows = selectAll(tx);
    const known = new Set(rows.map((row) => row.id));
    if (ids.length !== rows.length || !ids.every((id) => known.has(id))) {
      throw new BusinessError(400, CATEGORY_ORDER_STALE_MESSAGE);
    }
    const orderById = new Map(rows.map((row) => [row.id, row.sortOrder]));
    ids.forEach((id, index) => {
      const oldOrder = orderById.get(id);
      const newOrder = index + 1;
      if (oldOrder === newOrder) return;
      tx.update(expenseSubcategories)
        .set({ sortOrder: newOrder })
        .where(eq(expenseSubcategories.id, id))
        .run();
      recordAudit(
        tx,
        {
          entity: "expense_subcategory",
          entityId: id,
          action: "update",
          before: { order: oldOrder },
          after: { order: newOrder },
        },
        now,
      );
    });
  });
  return listExpenseSubcategories(db);
}

/**
 * Deletes one subcategory and audits it, keeping the order 1..n so the next reorder audits
 * only what the owner moved (as FR-14). The caller has checked that no expense uses it.
 */
function removeSubcategory(tx: Tx, row: Row, now: Date): void {
  const before = auditSnapshot(tx, row);
  tx.delete(expenseSubcategories).where(eq(expenseSubcategories.id, row.id)).run();
  tx.update(expenseSubcategories)
    .set({ sortOrder: sql`${expenseSubcategories.sortOrder} - 1` })
    .where(gt(expenseSubcategories.sortOrder, row.sortOrder))
    .run();
  recordAudit(
    tx,
    { entity: "expense_subcategory", entityId: row.id, action: "delete", before },
    now,
  );
}

/** FR-38: deletes a subcategory no expense ever used; otherwise blocks and suggests deactivating. */
export function deleteExpenseSubcategory(db: AppDatabase, id: number, now: Date): void {
  db.transaction((tx) => {
    const current = findOne(tx, id);
    const used = tx
      .select({ value: count() })
      .from(expenses)
      .where(eq(expenses.expenseSubcategoryId, id))
      .get();
    if (!canDeleteCategory(used?.value ?? 0)) {
      throw new BusinessError(409, EXPENSE_SUBCATEGORY_TEXTS.inUse, CATEGORY_IN_USE_CODE);
    }
    removeSubcategory(tx, current, now);
  });
}

/**
 * FR-14 / FR-38: when a never-used category is deleted, its subcategories go with it, each
 * with its own audit row, in the caller's transaction. They are never used either: an
 * expense's subcategory is always of the expense's category (RN-17), and the category has
 * no expense.
 */
export function deleteSubcategoriesOfCategory(tx: Tx, expenseCategoryId: number, now: Date): void {
  // Re-read after each delete: closing the order gap renumbers the rows that follow.
  for (;;) {
    const next = tx
      .select()
      .from(expenseSubcategories)
      .where(eq(expenseSubcategories.expenseCategoryId, expenseCategoryId))
      .orderBy(asc(expenseSubcategories.sortOrder))
      .get();
    if (!next) return;
    removeSubcategory(tx, next, now);
  }
}
