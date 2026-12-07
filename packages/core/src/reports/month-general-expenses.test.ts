import { describe, expect, it } from "vitest";
import type { ExpenseCategory } from "../catalog/categories";
import type { ExpenseSubcategory } from "../catalog/expense-subcategories";
import type { SupplierCategory } from "../catalog/supplier-categories";
import { generalExpensesOfMonthCents } from "../expenses/expense-totals";
import type { Expense } from "../expenses/expenses";
import { buildMonthGeneralExpenses } from "./month-general-expenses";

const categories: ExpenseCategory[] = [
  { id: 1, name: "Acessórios", order: 1, active: true, group: "general", supplierCategoryId: null },
  {
    id: 2,
    name: "Alimentação",
    order: 2,
    active: true,
    group: "general",
    supplierCategoryId: null,
  },
  { id: 3, name: "Antiga", order: 3, active: false, group: "general", supplierCategoryId: null },
  { id: 9, name: "Kalunga", order: 9, active: true, group: "suppliers", supplierCategoryId: null },
  {
    id: 8,
    name: "Casa Forte",
    order: 8,
    active: true,
    group: "suppliers",
    supplierCategoryId: null,
  },
  {
    id: 10,
    name: "Fornecedor velho",
    order: 10,
    active: false,
    group: "suppliers",
    supplierCategoryId: null,
  },
];

// RN-17: subcategories of the Geral categories (ids 1 and 3); "Velha" is inactive.
const subcategories: ExpenseSubcategory[] = [
  { id: 52, expenseCategoryId: 1, name: "Capas", order: 2, active: true },
  { id: 51, expenseCategoryId: 1, name: "Películas", order: 1, active: true },
  { id: 53, expenseCategoryId: 1, name: "Velha", order: 3, active: false },
  { id: 54, expenseCategoryId: 3, name: "Da antiga", order: 4, active: false },
];

// RN-18: supplier categories; none is set on the suppliers above (each test sets its own).
const supplierCategories: SupplierCategory[] = [
  { id: 72, name: "Papelaria", order: 2, active: true },
  { id: 71, name: "Toners", order: 1, active: true },
  { id: 73, name: "Antiga", order: 3, active: false },
];

let nextId = 1;
function expense(
  categoryId: number,
  paymentDate: string,
  amountCents: number,
  subcategoryId: number | null = null,
): Expense {
  const category = categories.find((c) => c.id === categoryId)!;
  const subcategory = subcategories.find((s) => s.id === subcategoryId);
  const id = nextId++;
  return {
    id,
    type: "general",
    status: "paid",
    paymentDate,
    createdAt: `2026-11-01T12:00:${String(id % 60).padStart(2, "0")}.000Z`,
    expenseCategoryId: categoryId,
    expenseCategoryName: category.name,
    expenseCategoryOrder: category.order,
    expenseSubcategoryId: subcategory?.id ?? null,
    expenseSubcategoryName: subcategory?.name ?? null,
    description: null,
    amountCents,
    paymentMeans: "pix",
    paidFromTill: false,
  };
}

describe("buildMonthGeneralExpenses (FR-21, RN-08)", () => {
  it("RN-08: totals by category, by payment date in the month", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [
        expense(1, "2026-11-01", 1000),
        expense(1, "2026-11-30", 250),
        expense(2, "2026-11-10", 2000),
        // Paid in another month: not counted here (cash basis, A-06).
        expense(1, "2026-10-31", 9999),
        expense(2, "2026-12-01", 9999),
      ],
    });
    const general = report.general.categories;
    expect(general.find((c) => c.name === "Acessórios")!.totalCents).toBe(1250);
    expect(general.find((c) => c.name === "Alimentação")!.totalCents).toBe(2000);
    expect(report.totalCents).toBe(3250);
  });

  it("RN-08: each expense counts in exactly one category; Σ categories = total = RN-08", () => {
    const expenses = [
      expense(1, "2026-11-01", 1000),
      expense(9, "2026-11-02", 30000),
      expense(8, "2026-11-03", 12345),
      expense(2, "2026-11-04", 2000),
    ];
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses,
    });
    const all = [...report.general.categories, ...report.suppliers.categories];
    const listed = all.flatMap((category) => category.expenses.map((e) => e.id));
    expect(listed.sort()).toEqual(expenses.map((e) => e.id).sort());
    expect(new Set(listed).size).toBe(listed.length);
    expect(all.reduce((sum, c) => sum + c.totalCents, 0)).toBe(report.totalCents);
    expect(report.totalCents).toBe(generalExpensesOfMonthCents(expenses, "2026-11"));
  });

  it("FR-21: suppliers are grouped with their subtotal; total geral = Geral + Fornecedores", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [
        expense(1, "2026-11-01", 1000),
        expense(9, "2026-11-02", 30000),
        expense(8, "2026-11-03", 12345),
      ],
    });
    // Display order, active ones only (the inactive have nothing this month).
    expect(report.general.categories.map((c) => c.name)).toEqual(["Acessórios", "Alimentação"]);
    expect(report.suppliers.categories.map((c) => c.name)).toEqual(["Casa Forte", "Kalunga"]);
    expect(report.general.subtotalCents).toBe(1000);
    expect(report.suppliers.subtotalCents).toBe(42345);
    expect(report.totalCents).toBe(43345);
  });

  it("FR-21: an inactive category with expenses in the month is listed", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [expense(3, "2026-11-05", 500), expense(10, "2026-11-06", 800)],
    });
    expect(report.general.categories.map((c) => c.name)).toContain("Antiga");
    expect(report.suppliers.categories.map((c) => c.name)).toContain("Fornecedor velho");
  });

  it("FR-21: lists each category's entries by payment date", () => {
    const late = expense(2, "2026-11-20", 300);
    const early = expense(2, "2026-11-03", 200);
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [late, early],
    });
    const food = report.general.categories.find((c) => c.name === "Alimentação")!;
    expect(food.expenses.map((e) => e.id)).toEqual([early.id, late.id]);
  });

  it("RN-08: only general expenses count (fixed expenses are RN-09)", () => {
    const fixed = { ...expense(1, "2026-11-05", 7000), type: "fixed" as const };
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [fixed, expense(1, "2026-11-05", 100)],
    });
    expect(report.totalCents).toBe(100);
  });

  it("FR-21: an empty month is all zeros", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [],
    });
    expect(report.totalCents).toBe(0);
    expect(report.general.subtotalCents).toBe(0);
    expect(report.suppliers.subtotalCents).toBe(0);
    expect(report.general.categories.every((c) => c.totalCents === 0)).toBe(true);
  });

  it('RN-17: Σ subcategories + "Sem subcategoria" = category total', () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [
        expense(1, "2026-11-01", 1000, 51),
        expense(1, "2026-11-02", 2500, 51),
        expense(1, "2026-11-03", 700, 52),
        expense(1, "2026-11-04", 333),
      ],
    });
    const accessories = report.general.categories.find((c) => c.name === "Acessórios")!;
    expect(accessories.totalCents).toBe(4533);
    // Subcategory display order, the inactive one without movement left out, then "Sem
    // subcategoria" last, even when it is R$ 0,00 elsewhere.
    expect(accessories.subcategories).toEqual([
      {
        expenseSubcategoryId: 51,
        name: "Películas",
        active: true,
        totalCents: 3500,
        expenseCount: 2,
      },
      { expenseSubcategoryId: 52, name: "Capas", active: true, totalCents: 700, expenseCount: 1 },
      {
        expenseSubcategoryId: null,
        name: "Sem subcategoria",
        active: true,
        totalCents: 333,
        expenseCount: 1,
      },
    ]);
    const sum = accessories.subcategories.reduce((total, s) => total + s.totalCents, 0);
    expect(sum).toBe(accessories.totalCents);
  });

  it("RN-08: subcategories never change the category totals or the total geral", () => {
    const withSubcategories = [
      expense(1, "2026-11-01", 1000, 51),
      expense(1, "2026-11-02", 2000, 52),
      expense(2, "2026-11-03", 500),
      expense(9, "2026-11-04", 4000),
    ];
    const withoutSubcategories = withSubcategories.map((e) => ({
      ...e,
      expenseSubcategoryId: null,
      expenseSubcategoryName: null,
    }));
    const a = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: withSubcategories,
    });
    const b = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: withoutSubcategories,
    });
    expect(a.totalCents).toBe(b.totalCents);
    expect(a.totalCents).toBe(generalExpensesOfMonthCents(withSubcategories, "2026-11"));
    expect(a.general.categories.map((c) => c.totalCents)).toEqual(
      b.general.categories.map((c) => c.totalCents),
    );
  });

  it("FR-21: an inactive subcategory with expenses in the month is listed", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [expense(1, "2026-11-01", 900, 53)],
    });
    const accessories = report.general.categories.find((c) => c.name === "Acessórios")!;
    expect(accessories.subcategories.map((s) => [s.name, s.active, s.totalCents])).toEqual([
      ["Películas", true, 0],
      ["Capas", true, 0],
      ["Velha", false, 900],
      ["Sem subcategoria", true, 0],
    ]);
  });

  it("FR-21: no breakdown for a category without subcategories, nor for suppliers", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories,
      expenses: [expense(2, "2026-11-01", 100), expense(9, "2026-11-02", 200)],
    });
    expect(report.general.categories.find((c) => c.name === "Alimentação")!.subcategories).toEqual(
      [],
    );
    expect(report.suppliers.categories.every((c) => c.subcategories.length === 0)).toBe(true);
  });
});

describe("buildMonthGeneralExpenses: supplier categories (FR-21, RN-18)", () => {
  /** The fixture's categories with Kalunga (9) in Papelaria and Casa Forte (8) in Toners. */
  function withSupplierCategories(map: Record<number, number | null>): ExpenseCategory[] {
    return categories.map((category) =>
      Object.hasOwn(map, category.id)
        ? { ...category, supplierCategoryId: map[category.id] ?? null }
        : category,
    );
  }

  it('RN-18: Σ supplier categories + "Sem categoria" = Fornecedores subtotal', () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories: withSupplierCategories({ 9: 72, 8: 71 }),
      subcategories,
      supplierCategories,
      expenses: [
        expense(9, "2026-11-02", 30000),
        expense(9, "2026-11-12", 1000),
        expense(8, "2026-11-03", 12345),
        expense(10, "2026-11-04", 800),
        expense(1, "2026-11-05", 999),
      ],
    });
    // Display order (Toners, Papelaria), the inactive one without suppliers left out, then
    // "Sem categoria" (the inactive supplier with expenses this month has none).
    expect(report.suppliers.supplierCategories).toEqual([
      {
        supplierCategoryId: 71,
        name: "Toners",
        active: true,
        subtotalCents: 12345,
        expenseCount: 1,
        expenseCategoryIds: [8],
      },
      {
        supplierCategoryId: 72,
        name: "Papelaria",
        active: true,
        subtotalCents: 31000,
        expenseCount: 2,
        expenseCategoryIds: [9],
      },
      {
        supplierCategoryId: null,
        name: "Sem categoria",
        active: true,
        subtotalCents: 800,
        expenseCount: 1,
        expenseCategoryIds: [10],
      },
    ]);
    const sum = report.suppliers.supplierCategories.reduce((t, c) => t + c.subtotalCents, 0);
    expect(sum).toBe(report.suppliers.subtotalCents);
    expect(report.suppliers.subtotalCents).toBe(44145);
    // The Geral group has no supplier blocks (RN-18: only suppliers have one).
    expect(report.general.categories.every((c) => c.supplierCategoryId === null)).toBe(true);
  });

  it("RN-18: every listed supplier is in exactly one block, in display order", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories: withSupplierCategories({ 9: 71, 8: 71 }),
      subcategories,
      supplierCategories,
      expenses: [],
    });
    const ids = report.suppliers.supplierCategories.flatMap((c) => c.expenseCategoryIds);
    expect(ids).toEqual([8, 9]);
    expect(report.suppliers.categories.map((c) => c.expenseCategoryId)).toEqual([8, 9]);
    // An active supplier category without suppliers is shown at R$ 0,00, and so is "Sem
    // categoria" when every supplier has one.
    expect(
      report.suppliers.supplierCategories.map((c) => [c.name, c.subtotalCents, c.expenseCount]),
    ).toEqual([
      ["Toners", 0, 0],
      ["Papelaria", 0, 0],
      ["Sem categoria", 0, 0],
    ]);
    expect(report.suppliers.categories.map((c) => c.supplierCategoryId)).toEqual([71, 71]);
  });

  it("RN-18: an inactive supplier category with a listed supplier is shown", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories: withSupplierCategories({ 9: 73 }),
      subcategories,
      supplierCategories,
      expenses: [expense(9, "2026-11-02", 500)],
    });
    expect(
      report.suppliers.supplierCategories.map((c) => [c.name, c.active, c.subtotalCents]),
    ).toEqual([
      ["Toners", true, 0],
      ["Papelaria", true, 0],
      ["Antiga", false, 500],
      ["Sem categoria", true, 0],
    ]);
  });

  it("RN-18: no blocks when no supplier category is listed (the suppliers stay flat)", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories,
      subcategories,
      supplierCategories: [{ id: 73, name: "Antiga", order: 3, active: false }],
      expenses: [expense(9, "2026-11-02", 500)],
    });
    expect(report.suppliers.supplierCategories).toEqual([]);
    expect(report.general.supplierCategories).toEqual([]);
  });

  it("RN-18: changing a supplier's category regroups it without changing any total", () => {
    const expenses = [expense(9, "2026-11-02", 30000), expense(8, "2026-11-03", 12345)];
    const before = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories: withSupplierCategories({ 9: 72, 8: 71 }),
      subcategories,
      supplierCategories,
      expenses,
    });
    const after = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories: withSupplierCategories({ 9: 71, 8: 71 }),
      subcategories,
      supplierCategories,
      expenses,
    });
    const toners = (report: typeof before) =>
      report.suppliers.supplierCategories.find((c) => c.name === "Toners")!;
    expect(toners(before).expenseCategoryIds).toEqual([8]);
    expect(toners(after).expenseCategoryIds).toEqual([8, 9]);
    expect(toners(after).subtotalCents).toBe(42345);
    expect(after.suppliers.subtotalCents).toBe(before.suppliers.subtotalCents);
    expect(after.totalCents).toBe(before.totalCents);
    expect(after.suppliers.categories.map((c) => c.totalCents)).toEqual(
      before.suppliers.categories.map((c) => c.totalCents),
    );
  });

  it("FR-21: Σ subcategories = each category's total and Σ supplier categories = the subtotal", () => {
    const report = buildMonthGeneralExpenses({
      yearMonth: "2026-11",
      categories: withSupplierCategories({ 9: 72 }),
      subcategories,
      supplierCategories,
      expenses: [
        expense(1, "2026-11-01", 1000, 51),
        expense(1, "2026-11-02", 333),
        expense(9, "2026-11-03", 4000),
        expense(8, "2026-11-04", 250),
      ],
    });
    for (const category of report.general.categories) {
      if (category.subcategories.length === 0) continue;
      const sum = category.subcategories.reduce((t, s) => t + s.totalCents, 0);
      expect(sum).toBe(category.totalCents);
    }
    const sum = report.suppliers.supplierCategories.reduce((t, c) => t + c.subtotalCents, 0);
    expect(sum).toBe(report.suppliers.subtotalCents);
    expect(report.totalCents).toBe(5583);
  });
});
