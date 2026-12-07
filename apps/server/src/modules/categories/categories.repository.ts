import { asc, count, eq, gt, max, sql } from "drizzle-orm";
import {
  canDeleteCategory,
  CATEGORY_IN_USE_CODE,
  CATEGORY_ORDER_STALE_MESSAGE,
  CATEGORY_TEXTS,
  categoryNameKey,
  EXPENSE_SUBCATEGORY_TEXTS,
  SUPPLIER_CATEGORY_TEXTS,
  type AuditValues,
  type CategoryKind,
  type ExpenseCategory,
  type ExpenseCategoryGroup,
  type SaleCategory,
} from "@color-bms/core";
import type { AppDatabase, AppTransaction } from "../../db/client";
import { BusinessError } from "../../http/route-helpers";
import {
  expenseCategories,
  expenses,
  saleCategories,
  sales,
  supplierCategories,
} from "../../db/schema";
import { recordAudit } from "../audit/audit.repository";
import {
  categoryHasSubcategories,
  deleteSubcategoriesOfCategory,
} from "../expense-subcategories/expense-subcategories.repository";

/**
 * FR-14: sale tabs, general-expense categories and (FR-39) supplier categories. The three
 * tables have the same columns, except that expense categories also have a `group` and a
 * supplier category, so one set of functions serves them all: `kind` picks the table, the
 * audit entity and the pt-BR messages.
 *
 * Every write and its audit row (FR-18) run in one transaction.
 */

/** A category business error (FR-14); the routes send it with its pt-BR message. */
export class CategoryError extends BusinessError {}

type Tx = AppTransaction;

const TABLES = {
  sale: saleCategories,
  expense: expenseCategories,
  supplier_category: supplierCategories,
} as const;
const AUDIT_ENTITY = {
  sale: "sale_category",
  expense: "expense_category",
  supplier_category: "supplier_category",
} as const;

/** Columns every table has; expense categories add `group` and `supplierCategoryId`. */
interface CategoryRow {
  id: number;
  name: string;
  nameKey: string;
  sortOrder: number;
  active: boolean;
  group?: ExpenseCategoryGroup;
  supplierCategoryId?: number | null;
}

/** Sale tabs and supplier categories have the same shape; expense categories add two fields. */
export type CategoryOf<K extends CategoryKind> = K extends "expense"
  ? ExpenseCategory
  : SaleCategory;

/** What creating a category needs: expense categories also need their group. */
export type CreateCategoryInput<K extends CategoryKind> = K extends "expense"
  ? { name: string; group: ExpenseCategoryGroup }
  : { name: string };

/**
 * Fields the owner can change. `group` and `supplierCategoryId` (FR-39: null clears it) only
 * exist for expense categories.
 */
export interface CategoryChanges {
  name?: string;
  active?: boolean;
  group?: ExpenseCategoryGroup;
  supplierCategoryId?: number | null;
}

function toCategory<K extends CategoryKind>(row: CategoryRow): CategoryOf<K> {
  const base = { id: row.id, name: row.name, order: row.sortOrder, active: row.active };
  return (
    row.group === undefined
      ? base
      : { ...base, group: row.group, supplierCategoryId: row.supplierCategoryId ?? null }
  ) as CategoryOf<K>;
}

/** FR-39: a supplier category's name for the audit log (like an expense's category). */
function supplierCategoryName(tx: Tx, id: number | null | undefined): string | null {
  if (id === null || id === undefined) return null;
  const found = tx
    .select({ name: supplierCategories.name })
    .from(supplierCategories)
    .where(eq(supplierCategories.id, id))
    .get();
  return found?.name ?? null;
}

/**
 * The record as stored in the audit log (FR-18). An expense category also stores its group,
 * and a supplier its supplier category by name (FR-39; Geral categories never have one).
 */
function auditSnapshot(tx: Tx, row: CategoryRow): AuditValues {
  return {
    name: row.name,
    ...(row.group === undefined ? {} : { group: row.group }),
    ...(row.group === "suppliers"
      ? { supplierCategory: supplierCategoryName(tx, row.supplierCategoryId) }
      : {}),
    order: row.sortOrder,
    active: row.active,
  };
}

// Drizzle cannot type a query on "one of three tables", so the reads and writes below go
// through these helpers. They only touch the columns every table shares (plus the expense
// categories' own columns).

function selectAll(db: AppDatabase | Tx, kind: CategoryKind): CategoryRow[] {
  const table = TABLES[kind];
  return db
    .select()
    .from(table)
    .orderBy(asc(table.sortOrder), asc(table.id))
    .all() as CategoryRow[];
}

function selectOne(tx: Tx, kind: CategoryKind, id: number): CategoryRow | undefined {
  const table = TABLES[kind];
  return tx.select().from(table).where(eq(table.id, id)).get() as CategoryRow | undefined;
}

/** Updates one row. Branches on `kind` so Drizzle can type the columns of each table. */
function updateRow(tx: Tx, kind: CategoryKind, id: number, set: Partial<CategoryRow>): void {
  if (kind === "expense") {
    tx.update(expenseCategories).set(set).where(eq(expenseCategories.id, id)).run();
    return;
  }
  const { group: _group, supplierCategoryId: _supplierCategoryId, ...common } = set;
  if (kind === "sale") {
    tx.update(saleCategories).set(common).where(eq(saleCategories.id, id)).run();
  } else {
    tx.update(supplierCategories).set(common).where(eq(supplierCategories.id, id)).run();
  }
}

/**
 * FR-14: after a delete, moves every later category up by one so the order stays 1..n.
 * Otherwise the next reorder would renumber them all and fill the audit log with order
 * changes the owner never made. No audit rows: the delete row already explains the shift.
 */
function closeOrderGap(tx: Tx, kind: CategoryKind, removedOrder: number): void {
  if (kind === "expense") {
    tx.update(expenseCategories)
      .set({ sortOrder: sql`${expenseCategories.sortOrder} - 1` })
      .where(gt(expenseCategories.sortOrder, removedOrder))
      .run();
  } else if (kind === "sale") {
    tx.update(saleCategories)
      .set({ sortOrder: sql`${saleCategories.sortOrder} - 1` })
      .where(gt(saleCategories.sortOrder, removedOrder))
      .run();
  } else {
    tx.update(supplierCategories)
      .set({ sortOrder: sql`${supplierCategories.sortOrder} - 1` })
      .where(gt(supplierCategories.sortOrder, removedOrder))
      .run();
  }
}

/**
 * FR-14: how many sales (tabs), expenses (expense categories) or suppliers (FR-39: supplier
 * categories) use this category. Delete is allowed only at 0.
 */
function countUsages(tx: Tx, kind: CategoryKind, id: number): number {
  let used: { value: number } | undefined;
  if (kind === "sale") {
    used = tx.select({ value: count() }).from(sales).where(eq(sales.saleCategoryId, id)).get();
  } else if (kind === "expense") {
    used = tx
      .select({ value: count() })
      .from(expenses)
      .where(eq(expenses.expenseCategoryId, id))
      .get();
  } else {
    used = tx
      .select({ value: count() })
      .from(expenseCategories)
      .where(eq(expenseCategories.supplierCategoryId, id))
      .get();
  }
  return used?.value ?? 0;
}

/**
 * FR-39 / RN-18: the supplier category a supplier may get: it must exist and be active. A
 * supplier keeps its current one even after it was deactivated (the caller only checks a
 * change).
 */
function assertSupplierCategoryIsActive(tx: Tx, id: number): void {
  const found = tx
    .select({ active: supplierCategories.active })
    .from(supplierCategories)
    .where(eq(supplierCategories.id, id))
    .get();
  if (!found?.active) throw new CategoryError(400, SUPPLIER_CATEGORY_TEXTS.notActive);
}

/** FR-14: blocks a name already used by another category of the same list. */
function assertNameIsFree(tx: Tx, kind: CategoryKind, nameKey: string, exceptId?: number): void {
  const table = TABLES[kind];
  const other = tx.select({ id: table.id }).from(table).where(eq(table.nameKey, nameKey)).get();
  if (other && other.id !== exceptId) {
    throw new CategoryError(409, CATEGORY_TEXTS[kind].duplicate);
  }
}

/**
 * FR-14: the list in display order. `active: true` is what sale/expense forms offer,
 * `active: false` only the deactivated ones, and undefined everything.
 */
export function listCategories<K extends CategoryKind>(
  db: AppDatabase | Tx,
  kind: K,
  active?: boolean,
): CategoryOf<K>[] {
  return selectAll(db, kind)
    .filter((row) => active === undefined || row.active === active)
    .map((row) => toCategory<K>(row));
}

/** FR-14: creates an active category at the end of the list. */
export function createCategory<K extends CategoryKind>(
  db: AppDatabase,
  kind: K,
  input: CreateCategoryInput<K>,
  now: Date = new Date(),
): CategoryOf<K> {
  return db.transaction((tx) => {
    const table = TABLES[kind];
    const nameKey = categoryNameKey(input.name);
    assertNameIsFree(tx, kind, nameKey);

    const last = tx
      .select({ value: max(table.sortOrder) })
      .from(table)
      .get();
    const values = { name: input.name, nameKey, sortOrder: (last?.value ?? 0) + 1, active: true };
    let row: CategoryRow;
    if ("group" in input) {
      row = tx
        .insert(expenseCategories)
        .values({ ...values, group: input.group })
        .returning()
        .get();
    } else if (kind === "sale") {
      row = tx.insert(saleCategories).values(values).returning().get();
    } else {
      row = tx.insert(supplierCategories).values(values).returning().get();
    }

    recordAudit(
      tx,
      {
        entity: AUDIT_ENTITY[kind],
        entityId: row.id,
        action: "create",
        after: auditSnapshot(tx, row),
      },
      now,
    );
    return toCategory<K>(row);
  });
}

/**
 * FR-14: renames, deactivates/reactivates and (expense categories) changes the group and
 * (FR-39, suppliers) the supplier category. The id never changes, so sales and expenses keep
 * pointing at this category (spec §6.3).
 * Only the fields that really changed go to the audit log; no change, no audit row.
 */
export function updateCategory<K extends CategoryKind>(
  db: AppDatabase,
  kind: K,
  id: number,
  changes: CategoryChanges,
  now: Date = new Date(),
): CategoryOf<K> {
  return db.transaction((tx) => {
    const current = selectOne(tx, kind, id);
    if (!current) throw new CategoryError(404, CATEGORY_TEXTS[kind].notFound);

    const set: Partial<CategoryRow> = {};
    const before: AuditValues = {};
    const after: AuditValues = {};

    if (changes.name !== undefined && changes.name !== current.name) {
      const nameKey = categoryNameKey(changes.name);
      assertNameIsFree(tx, kind, nameKey, id);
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
    if (kind === "expense" && changes.group !== undefined && changes.group !== current.group) {
      // FR-38 / RN-17: only Geral categories have subcategories, so one with any (active or
      // not) stays in Geral.
      if (changes.group === "suppliers" && categoryHasSubcategories(tx, id)) {
        throw new CategoryError(409, EXPENSE_SUBCATEGORY_TEXTS.categoryHasSubcategories);
      }
      set.group = changes.group;
      before.group = current.group;
      after.group = changes.group;
    }
    if (kind === "expense") applySupplierCategoryChange(tx, current, changes, set, before, after);

    if (Object.keys(set).length === 0) return toCategory<K>(current);

    updateRow(tx, kind, id, set);
    recordAudit(
      tx,
      { entity: AUDIT_ENTITY[kind], entityId: id, action: "update", before, after },
      now,
    );
    return toCategory<K>({ ...current, ...set });
  });
}

/**
 * FR-39 / RN-18: the supplier category part of an expense category update, added to `set` and
 * to the audit values (by name). Only suppliers have one: moving a supplier to Geral clears it,
 * and setting one on a Geral category is refused. A new one must be active.
 */
function applySupplierCategoryChange(
  tx: Tx,
  current: CategoryRow,
  changes: CategoryChanges,
  set: Partial<CategoryRow>,
  before: AuditValues,
  after: AuditValues,
): void {
  const currentId = current.supplierCategoryId ?? null;
  const group = set.group ?? current.group;
  let next = changes.supplierCategoryId === undefined ? currentId : changes.supplierCategoryId;
  if (next !== null && group !== "suppliers") {
    // Moving to Geral without saying anything clears it; asking for one on Geral is refused.
    if (changes.supplierCategoryId === undefined) next = null;
    else throw new CategoryError(409, SUPPLIER_CATEGORY_TEXTS.onlySuppliers);
  }
  if (next === currentId) return;
  if (next !== null) assertSupplierCategoryIsActive(tx, next);
  set.supplierCategoryId = next;
  before.supplierCategory = supplierCategoryName(tx, currentId);
  after.supplierCategory = supplierCategoryName(tx, next);
}

/**
 * FR-14: sets the display order. `ids` must list every category exactly once; otherwise the
 * list changed since the page loaded and we refuse instead of guessing.
 * Each category whose position changed gets its own audit row.
 */
export function reorderCategories<K extends CategoryKind>(
  db: AppDatabase,
  kind: K,
  ids: number[],
  now: Date = new Date(),
): CategoryOf<K>[] {
  db.transaction((tx) => {
    const rows = selectAll(tx, kind);
    const known = new Set(rows.map((row) => row.id));
    if (ids.length !== rows.length || !ids.every((id) => known.has(id))) {
      throw new CategoryError(400, CATEGORY_ORDER_STALE_MESSAGE);
    }

    const orderById = new Map(rows.map((row) => [row.id, row.sortOrder]));
    ids.forEach((id, index) => {
      const oldOrder = orderById.get(id);
      const newOrder = index + 1;
      if (oldOrder === newOrder) return;
      updateRow(tx, kind, id, { sortOrder: newOrder });
      recordAudit(
        tx,
        {
          entity: AUDIT_ENTITY[kind],
          entityId: id,
          action: "update",
          before: { order: oldOrder },
          after: { order: newOrder },
        },
        now,
      );
    });
  });
  return listCategories(db, kind);
}

/**
 * FR-14: deletes a category that was never used; otherwise blocks and suggests deactivating.
 * An expense category's subcategories (FR-38) are deleted with it, each audited.
 */
export function deleteCategory(
  db: AppDatabase,
  kind: CategoryKind,
  id: number,
  now: Date = new Date(),
): void {
  db.transaction((tx) => {
    const table = TABLES[kind];
    const current = selectOne(tx, kind, id);
    if (!current) throw new CategoryError(404, CATEGORY_TEXTS[kind].notFound);
    if (!canDeleteCategory(countUsages(tx, kind, id))) {
      throw new CategoryError(409, CATEGORY_TEXTS[kind].inUse, CATEGORY_IN_USE_CODE);
    }

    const before = auditSnapshot(tx, current);
    if (kind === "expense") deleteSubcategoriesOfCategory(tx, id, now);
    tx.delete(table).where(eq(table.id, id)).run();
    closeOrderGap(tx, kind, current.sortOrder);
    recordAudit(tx, { entity: AUDIT_ENTITY[kind], entityId: id, action: "delete", before }, now);
  });
}
