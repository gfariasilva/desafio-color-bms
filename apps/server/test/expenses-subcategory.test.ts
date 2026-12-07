import { describe, expect, it } from "vitest";
import {
  dayReportResponseSchema,
  EXPENSE_SUBCATEGORY_TEXTS,
  expenseSchema,
  expenseSubcategoryListResponseSchema,
  expenseSubcategorySchema,
  monthGeneralExpensesResponseSchema,
} from "@color-bms/core";
import {
  createExpense,
  expenseAudit,
  expenseCategoryId,
  getDayExpenses,
  postExpense,
} from "./expenses-fixture";
import { TODAY, useSalesApp } from "./sales-fixture";

/**
 * FR-06 with subcategories (RN-17): an expense may have one, always of its own category; it
 * details the category's total in FR-21 and never changes it (RN-08).
 */

const ctx = useSalesApp();
const STORE = "Despesas gerais (loja)";

async function limpeza() {
  const response = await ctx.app.inject({ method: "GET", url: "/api/expense-subcategories" });
  const found = expenseSubcategoryListResponseSchema
    .parse(response.json())
    .subcategories.find((sub) => sub.name === "Limpeza");
  if (!found) throw new Error("Limpeza not seeded");
  return found;
}

async function createSubcategory(categoryName: string, name: string) {
  const response = await ctx.app.inject({
    method: "POST",
    url: "/api/expense-subcategories",
    payload: { expenseCategoryId: await expenseCategoryId(ctx, categoryName), name },
  });
  expect(response.statusCode, response.body).toBe(201);
  return expenseSubcategorySchema.parse(response.json());
}

function patch(id: number, payload: Record<string, unknown>) {
  return ctx.app.inject({ method: "PATCH", url: `/api/expenses/${id}`, payload });
}

async function monthReport() {
  const response = await ctx.app.inject({
    method: "GET",
    url: "/api/months/2026-11/reports/general-expenses",
  });
  expect(response.statusCode, response.body).toBe(200);
  return monthGeneralExpensesResponseSchema.parse(response.json());
}

describe("FR-06: general expenses with a subcategory (RN-17)", () => {
  it("FR-06: R$ 50,00 in Limpeza counts in Despesas gerais (loja) (RN-08) and in Limpeza (FR-21)", async () => {
    const sub = await limpeza();
    const expense = await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
      amountCents: 5000,
      paymentMeans: "pix",
      description: "produtos de limpeza",
    });
    expect(expense).toMatchObject({
      expenseCategoryName: STORE,
      expenseSubcategoryId: sub.id,
      expenseSubcategoryName: "Limpeza",
    });
    // Another one in the same category, without subcategory.
    await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      amountCents: 1200,
      paymentMeans: "pix",
    });

    const report = await monthReport();
    const store = report.general.categories.find((c) => c.name === STORE)!;
    expect(store.totalCents).toBe(6200);
    expect(store.subcategories.map((s) => [s.name, s.totalCents])).toEqual([
      ["Limpeza", 5000],
      ["Sem subcategoria", 1200],
    ]);
    expect(report.totalCents).toBe(6200);
  });

  it("FR-06: an expense without subcategory has null (the field is optional)", async () => {
    const expense = await createExpense(ctx);
    expect(expense).toMatchObject({ expenseSubcategoryId: null, expenseSubcategoryName: null });
  });

  it("RN-17: refuses a subcategory of another category (400)", async () => {
    const sub = await limpeza();
    const response = await postExpense(ctx, {
      paymentDate: TODAY,
      expenseCategoryId: await expenseCategoryId(ctx, "Diversos"),
      expenseSubcategoryId: sub.id,
      amountCents: 5000,
      paymentMeans: "pix",
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: EXPENSE_SUBCATEGORY_TEXTS.notOfCategory });
  });

  it("FR-38: a deactivated subcategory is refused on a new expense, but an edit may keep it", async () => {
    const sub = await limpeza();
    const expense = await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
    });
    await ctx.app.inject({
      method: "PATCH",
      url: `/api/expense-subcategories/${sub.id}`,
      payload: { active: false },
    });

    const refused = await postExpense(ctx, {
      paymentDate: TODAY,
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
      amountCents: 100,
      paymentMeans: "pix",
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toEqual({ error: EXPENSE_SUBCATEGORY_TEXTS.notOfCategory });

    const kept = await patch(expense.id, { amountCents: 4600 });
    expect(kept.statusCode, kept.body).toBe(200);
    expect(expenseSchema.parse(kept.json()).expenseSubcategoryName).toBe("Limpeza");

    // FR-38: deactivated, it stays in the reports of the periods where it had movement.
    const store = (await monthReport()).general.categories.find((c) => c.name === STORE)!;
    expect(store.subcategories.map((s) => [s.name, s.active, s.totalCents])).toEqual([
      ["Limpeza", false, 4600],
      ["Sem subcategoria", true, 0],
    ]);
  });

  it("FR-06: changing the category clears the subcategory (audited), and one of the new category can be chosen", async () => {
    const sub = await limpeza();
    const expense = await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
    });
    const diversos = await expenseCategoryId(ctx, "Diversos");

    const moved = await patch(expense.id, { expenseCategoryId: diversos });
    expect(moved.statusCode, moved.body).toBe(200);
    expect(expenseSchema.parse(moved.json())).toMatchObject({
      expenseCategoryName: "Diversos",
      expenseSubcategoryId: null,
      expenseSubcategoryName: null,
    });
    const [entry] = await expenseAudit(ctx);
    expect(entry).toMatchObject({
      action: "update",
      before: { expenseCategory: STORE, expenseSubcategory: "Limpeza" },
      after: { expenseCategory: "Diversos", expenseSubcategory: null },
    });

    const other = await createSubcategory("Diversos", "Presentes");
    const chosen = await patch(expense.id, { expenseSubcategoryId: other.id });
    expect(chosen.statusCode, chosen.body).toBe(200);
    expect(expenseSchema.parse(chosen.json()).expenseSubcategoryName).toBe("Presentes");
  });

  it("FR-06: an edit can clear the subcategory with null, and leaving it out keeps it", async () => {
    const sub = await limpeza();
    const expense = await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
    });
    const kept = await patch(expense.id, { description: "balde" });
    expect(expenseSchema.parse(kept.json()).expenseSubcategoryId).toBe(sub.id);
    const cleared = await patch(expense.id, { expenseSubcategoryId: null });
    expect(expenseSchema.parse(cleared.json()).expenseSubcategoryId).toBeNull();
  });

  it("FR-18: the create audit row names the subcategory", async () => {
    const sub = await limpeza();
    await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
    });
    const [entry] = await expenseAudit(ctx);
    expect(entry).toMatchObject({
      action: "create",
      after: { expenseCategory: STORE, expenseSubcategory: "Limpeza" },
    });
  });

  it("FR-19: the day's expense list and the day report show the subcategory", async () => {
    const sub = await limpeza();
    await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
    });
    expect((await getDayExpenses(ctx, TODAY)).expenses[0]?.expenseSubcategoryName).toBe("Limpeza");
    const response = await ctx.app.inject({ method: "GET", url: `/api/days/${TODAY}/report` });
    expect(response.statusCode, response.body).toBe(200);
    expect(dayReportResponseSchema.parse(response.json()).expenses[0]?.expenseSubcategoryName).toBe(
      "Limpeza",
    );
  });

  it("RN-17: the database refuses an expense whose subcategory is of another category", async () => {
    const sub = await limpeza();
    const diversos = await expenseCategoryId(ctx, "Diversos");
    expect(() =>
      ctx.connection.sqlite
        .prepare(
          `insert into expenses (type, status, expense_category_id, expense_subcategory_id,
             amount_cents, payment_date, payment_means, paid_from_till, created_at)
           values ('general', 'paid', ?, ?, 100, ?, 'pix', 0, ?)`,
        )
        .run(diversos, sub.id, TODAY, new Date(0).toISOString()),
    ).toThrow(/not of the expense category/);
    const expense = await createExpense(ctx);
    expect(() =>
      ctx.connection.sqlite
        .prepare("update expenses set expense_subcategory_id = ? where id = ?")
        .run(sub.id, expense.id),
    ).toThrow(/not of the expense category/);
  });
});
