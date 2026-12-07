import { z } from "zod";
import {
  EXPENSE_CATEGORY_GROUPS,
  type ExpenseCategory,
  type ExpenseCategoryGroup,
} from "../catalog/categories";
import {
  WITHOUT_SUBCATEGORY_LABEL,
  type ExpenseSubcategory,
} from "../catalog/expense-subcategories";
import {
  WITHOUT_SUPPLIER_CATEGORY_LABEL,
  type SupplierCategory,
} from "../catalog/supplier-categories";
import { expensesTotalCents } from "../expenses/expense-totals";
import { expenseSchema, type Expense } from "../expenses/expenses";
import { yearMonthSchema, type YearMonth } from "../time/year-month";

/**
 * FR-21: the month's general expenses report ("Relatório Mês – Despesas gerais"): the total
 * of each category by payment date (RN-08), the "Fornecedores de materiais" group with its
 * subtotal, the total geral, and each category's entries. The monthly spreadsheet (FR-29,
 * #28) builds its "Despesas gerais" sheet from the same data.
 */

/**
 * RN-17: one subcategory of a Geral category in the month, or "Sem subcategoria" (id null):
 * the expenses of the category that have none.
 */
export const monthExpenseSubcategorySchema = z.object({
  expenseSubcategoryId: z.number().int().nullable(),
  name: z.string(),
  active: z.boolean(),
  /** Σ amount of the category's expenses in this subcategory (RN-08's date rule). */
  totalCents: z.number().int(),
  expenseCount: z.number().int(),
});
export type MonthExpenseSubcategory = z.infer<typeof monthExpenseSubcategorySchema>;

/** One category of the month, with its entries. */
export const monthExpenseCategorySchema = z.object({
  expenseCategoryId: z.number().int(),
  name: z.string(),
  /** Display order, for the category's color dot (design system). */
  order: z.number().int(),
  active: z.boolean(),
  group: z.enum(EXPENSE_CATEGORY_GROUPS),
  /** RN-18: the supplier's current supplier category; always null in the Geral group. */
  supplierCategoryId: z.number().int().nullable(),
  /** RN-08: Σ amount of the category's general expenses paid in the month. */
  totalCents: z.number().int(),
  /**
   * FR-21 / RN-17: the subtotal of each subcategory, then "Sem subcategoria" (always last).
   * Σ = `totalCents`. Empty when the category has no subcategory to show (no active one and
   * none with expenses in the month), which is always the case for Fornecedores (A-23).
   */
  subcategories: z.array(monthExpenseSubcategorySchema),
  /** FR-21: the entries, by payment date (then registration order). */
  expenses: z.array(expenseSchema),
});
export type MonthExpenseCategory = z.infer<typeof monthExpenseCategorySchema>;

/**
 * RN-18: one supplier category of the month with its suppliers, or "Sem categoria" (id null):
 * the suppliers that have none.
 */
export const monthSupplierCategorySchema = z.object({
  supplierCategoryId: z.number().int().nullable(),
  name: z.string(),
  active: z.boolean(),
  /** Σ totals of its suppliers in the month. */
  subtotalCents: z.number().int(),
  expenseCount: z.number().int(),
  /** Its suppliers, in display order: ids of the group's `categories`. */
  expenseCategoryIds: z.array(z.number().int()),
});
export type MonthSupplierCategory = z.infer<typeof monthSupplierCategorySchema>;

/** One group of categories (Geral or Fornecedores de materiais) with its subtotal. */
export const monthExpenseGroupSchema = z.object({
  categories: z.array(monthExpenseCategorySchema),
  subtotalCents: z.number().int(),
  /**
   * FR-21 / RN-18 (Fornecedores only): the suppliers grouped by supplier category, then "Sem
   * categoria" (always last). Σ subtotals = `subtotalCents`, and every supplier of `categories`
   * is in exactly one block. Empty when no supplier category is listed (none active and none
   * used by a listed supplier): the suppliers are then shown as a flat list. Always empty in
   * the Geral group.
   */
  supplierCategories: z.array(monthSupplierCategorySchema),
});
export type MonthExpenseGroup = z.infer<typeof monthExpenseGroupSchema>;

/** Response of GET /api/months/:yearMonth/reports/general-expenses (FR-21). */
export const monthGeneralExpensesResponseSchema = z.object({
  yearMonth: yearMonthSchema("Mês inválido."),
  general: monthExpenseGroupSchema,
  suppliers: monthExpenseGroupSchema,
  /** RN-08: total geral of the month's general expenses (= Geral + Fornecedores). */
  totalCents: z.number().int(),
});
export type MonthGeneralExpensesResponse = z.infer<typeof monthGeneralExpensesResponseSchema>;

/**
 * RN-08 / FR-21: groups the month's general expenses by category.
 *
 * - Only `general` expenses whose **payment date** falls in the month count (fixed expenses
 *   are RN-09, #17). Each expense has exactly one category (A-08), so it counts once.
 * - Categories: every active one, plus inactive ones with expenses in the month, in display
 *   order, split into the two groups (spec §6.1 "CategoriaDespesa").
 * - RN-17: inside a category, the same rule lists its subcategories, then "Sem subcategoria".
 *   They only split the category's total, which stays the RN-08 total.
 * - RN-18: the suppliers are grouped by their **current** supplier category, then "Sem
 *   categoria". The blocks only group the Fornecedores subtotal; they never change it.
 */
export function buildMonthGeneralExpenses(input: {
  yearMonth: YearMonth;
  categories: readonly ExpenseCategory[];
  subcategories: readonly ExpenseSubcategory[];
  supplierCategories: readonly SupplierCategory[];
  expenses: readonly Expense[];
}): MonthGeneralExpensesResponse {
  const ofMonth = input.expenses
    .filter(
      (expense) =>
        expense.type === "general" && expense.paymentDate.slice(0, 7) === input.yearMonth,
    )
    .sort(
      (a, b) =>
        a.paymentDate.localeCompare(b.paymentDate) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id - b.id,
    );

  const byCategory = new Map<number, Expense[]>();
  for (const expense of ofMonth) {
    const list = byCategory.get(expense.expenseCategoryId) ?? [];
    list.push(expense);
    byCategory.set(expense.expenseCategoryId, list);
  }

  const categories = [...input.categories]
    .sort((a, b) => a.order - b.order || a.id - b.id)
    .filter((category) => category.active || byCategory.has(category.id))
    .map((category): MonthExpenseCategory => {
      const expenses = byCategory.get(category.id) ?? [];
      return {
        expenseCategoryId: category.id,
        name: category.name,
        order: category.order,
        active: category.active,
        group: category.group,
        // RN-18: only suppliers have one (the database also refuses it on Geral).
        supplierCategoryId: category.group === "suppliers" ? category.supplierCategoryId : null,
        totalCents: expensesTotalCents(expenses),
        subcategories: subcategoryLines(
          input.subcategories.filter((sub) => sub.expenseCategoryId === category.id),
          expenses,
        ),
        expenses,
      };
    });

  const group = (name: ExpenseCategoryGroup): MonthExpenseGroup => {
    const list = categories.filter((category) => category.group === name);
    return {
      categories: list,
      subtotalCents: list.reduce((sum, category) => sum + category.totalCents, 0),
      supplierCategories:
        name === "suppliers" ? supplierBlocks(input.supplierCategories, list) : [],
    };
  };
  const general = group("general");
  const suppliers = group("suppliers");

  return {
    yearMonth: input.yearMonth,
    general,
    suppliers,
    totalCents: general.subtotalCents + suppliers.subtotalCents,
  };
}

/**
 * RN-17: the subcategory lines of one category: each active subcategory (and each inactive
 * one with expenses), in display order, then "Sem subcategoria". None when no subcategory is
 * listed, so a category without subcategories shows only its total.
 */
function subcategoryLines(
  subcategories: readonly ExpenseSubcategory[],
  expenses: readonly Expense[],
): MonthExpenseSubcategory[] {
  const line = (
    expenseSubcategoryId: number | null,
    name: string,
    active: boolean,
  ): MonthExpenseSubcategory => {
    const own = expenses.filter((expense) => expense.expenseSubcategoryId === expenseSubcategoryId);
    return {
      expenseSubcategoryId,
      name,
      active,
      totalCents: expensesTotalCents(own),
      expenseCount: own.length,
    };
  };
  const used = new Set(expenses.map((expense) => expense.expenseSubcategoryId));
  const listed = [...subcategories]
    .sort((a, b) => a.order - b.order || a.id - b.id)
    .filter((sub) => sub.active || used.has(sub.id))
    .map((sub) => line(sub.id, sub.name, sub.active));
  if (listed.length === 0) return [];
  return [...listed, line(null, WITHOUT_SUBCATEGORY_LABEL, true)];
}

/**
 * RN-18: the supplier blocks: each active supplier category (and each inactive one with a
 * listed supplier), in display order, then "Sem categoria". None when no supplier category is
 * listed, so the suppliers stay a flat list. A supplier whose category is not listed (it
 * cannot happen: an inactive one with a listed supplier is listed) would fall in "Sem
 * categoria", so Σ blocks is always the Fornecedores subtotal.
 */
function supplierBlocks(
  supplierCategories: readonly SupplierCategory[],
  suppliers: readonly MonthExpenseCategory[],
): MonthSupplierCategory[] {
  const used = new Set(suppliers.map((supplier) => supplier.supplierCategoryId));
  const listed = [...supplierCategories]
    .sort((a, b) => a.order - b.order || a.id - b.id)
    .filter((category) => category.active || used.has(category.id));
  if (listed.length === 0) return [];

  const listedIds = new Set(listed.map((category) => category.id));
  const block = (
    supplierCategoryId: number | null,
    name: string,
    active: boolean,
  ): MonthSupplierCategory => {
    const own = suppliers.filter((supplier) =>
      supplierCategoryId === null
        ? supplier.supplierCategoryId === null || !listedIds.has(supplier.supplierCategoryId)
        : supplier.supplierCategoryId === supplierCategoryId,
    );
    return {
      supplierCategoryId,
      name,
      active,
      subtotalCents: own.reduce((sum, supplier) => sum + supplier.totalCents, 0),
      expenseCount: own.reduce((sum, supplier) => sum + supplier.expenses.length, 0),
      expenseCategoryIds: own.map((supplier) => supplier.expenseCategoryId),
    };
  };
  return [
    ...listed.map((category) => block(category.id, category.name, category.active)),
    block(null, WITHOUT_SUPPLIER_CATEGORY_LABEL, true),
  ];
}
