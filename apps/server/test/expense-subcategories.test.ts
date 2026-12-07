import { describe, expect, it } from "vitest";
import {
  auditListResponseSchema,
  CATEGORY_IN_USE_CODE,
  categoryNameKey,
  EXPENSE_SUBCATEGORY_TEXTS,
  expenseSubcategoryListResponseSchema,
  expenseSubcategorySchema,
  INITIAL_EXPENSE_SUBCATEGORIES,
} from "@color-bms/core";
import { createExpense, expenseCategoryId } from "./expenses-fixture";
import { NOW, useSalesApp } from "./sales-fixture";

/**
 * FR-38 / RN-17: expense subcategories, managed with the FR-14 list rules through
 * /api/expense-subcategories. Every write is audited (FR-18, entity "expense_subcategory").
 */

const ctx = useSalesApp();
const URL = "/api/expense-subcategories";

async function list(query = "") {
  const response = await ctx.app.inject({ method: "GET", url: `${URL}${query}` });
  expect(response.statusCode, response.body).toBe(200);
  return expenseSubcategoryListResponseSchema.parse(response.json()).subcategories;
}

function post(payload: Record<string, unknown>) {
  return ctx.app.inject({ method: "POST", url: URL, payload });
}

function patch(id: number, payload: Record<string, unknown>) {
  return ctx.app.inject({ method: "PATCH", url: `${URL}/${id}`, payload });
}

async function create(categoryName: string, name: string) {
  const response = await post({
    expenseCategoryId: await expenseCategoryId(ctx, categoryName),
    name,
  });
  expect(response.statusCode, response.body).toBe(201);
  return expenseSubcategorySchema.parse(response.json());
}

async function audit() {
  const response = await ctx.app.inject({
    method: "GET",
    url: "/api/audit?entity=expense_subcategory",
  });
  return auditListResponseSchema.parse(response.json()).entries;
}

const STORE = "Despesas gerais (loja)";

async function limpeza() {
  const found = (await list()).find((sub) => sub.name === "Limpeza");
  if (!found) throw new Error("Limpeza not seeded");
  return found;
}

describe("RN-12 (1.1): seeded subcategories", () => {
  it("RN-12: seeds Limpeza under Despesas gerais (loja), active", async () => {
    const subcategories = await list();
    const store = await expenseCategoryId(ctx, STORE);
    expect(subcategories).toEqual([
      { id: expect.any(Number), expenseCategoryId: store, name: "Limpeza", order: 1, active: true },
    ]);
    expect(INITIAL_EXPENSE_SUBCATEGORIES).toEqual([{ category: STORE, name: "Limpeza" }]);
  });

  it("RN-12: the seeded name key matches the core rule, and the seed writes no audit row", async () => {
    const rows = ctx.connection.sqlite
      .prepare("select name, name_key from expense_subcategories")
      .all() as { name: string; name_key: string }[];
    for (const row of rows) expect(row.name_key).toBe(categoryNameKey(row.name));
    expect(await audit()).toEqual([]);
  });
});

describe("FR-38: manage expense subcategories", () => {
  it("FR-38: creates a subcategory at the end, active, offered to the expense form, audited", async () => {
    const created = await create(STORE, "Manutenção");
    expect(created).toMatchObject({ name: "Manutenção", order: 2, active: true });
    expect((await list("?active=true")).map((sub) => sub.name)).toEqual(["Limpeza", "Manutenção"]);

    const [entry] = await audit();
    expect(entry).toMatchObject({
      entity: "expense_subcategory",
      entityId: String(created.id),
      action: "create",
      at: NOW.toISOString(),
      before: null,
      after: { expenseCategory: STORE, name: "Manutenção", order: 2, active: true },
    });
  });

  it('FR-38: blocks "limpeza" in the same category; in another category the name is accepted', async () => {
    const duplicate = await post({
      expenseCategoryId: await expenseCategoryId(ctx, STORE),
      name: "limpéza",
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toEqual({ error: EXPENSE_SUBCATEGORY_TEXTS.duplicate });

    const other = await create("Despesas moto", "Limpeza");
    expect(other.name).toBe("Limpeza");
  });

  it("FR-38: blocks renaming to a name used in the same category; its own name in another case is fine", async () => {
    const created = await create(STORE, "Manutenção");
    const clash = await patch(created.id, { name: "LIMPEZA" });
    expect(clash.statusCode).toBe(409);
    expect(clash.json()).toEqual({ error: EXPENSE_SUBCATEGORY_TEXTS.duplicate });

    const recased = await patch(created.id, { name: "MANUTENÇÃO" });
    expect(recased.statusCode, recased.body).toBe(200);
    const [entry] = await audit();
    expect(entry).toMatchObject({
      action: "update",
      before: { name: "Manutenção" },
      after: { name: "MANUTENÇÃO" },
    });
  });

  it("FR-38: only Geral categories have subcategories (Fornecedores de materiais refused)", async () => {
    const response = await post({
      expenseCategoryId: await expenseCategoryId(ctx, "Kalunga"),
      name: "Papel",
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: EXPENSE_SUBCATEGORY_TEXTS.onlyGeneral });
  });

  it("FR-38: answers 404 for an unknown category or subcategory", async () => {
    const response = await post({ expenseCategoryId: 9999, name: "X" });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: EXPENSE_SUBCATEGORY_TEXTS.categoryNotFound });
    const missing = await patch(9999, { name: "X" });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: EXPENSE_SUBCATEGORY_TEXTS.notFound });
  });

  it("RN-17: a subcategory never changes category (PATCH refuses the field)", async () => {
    const sub = await limpeza();
    const response = await patch(sub.id, {
      expenseCategoryId: await expenseCategoryId(ctx, "Diversos"),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Uma subcategoria não muda de categoria." });
  });

  it("RN-17: the database refuses moving a subcategory to another category", async () => {
    const sub = await limpeza();
    const diversos = await expenseCategoryId(ctx, "Diversos");
    expect(() =>
      ctx.connection.sqlite
        .prepare("update expense_subcategories set expense_category_id = ? where id = ?")
        .run(diversos, sub.id),
    ).toThrow(/never changes category/);
  });

  it("FR-14: deactivates (hidden from the form, kept in the full list) and reactivates, audited", async () => {
    const sub = await limpeza();
    expect((await patch(sub.id, { active: false })).statusCode).toBe(200);
    expect(await list("?active=true")).toEqual([]);
    expect((await list()).map((s) => [s.name, s.active])).toEqual([["Limpeza", false]]);
    expect((await patch(sub.id, { active: true })).statusCode).toBe(200);
    const entries = await audit();
    expect(entries.map((e) => [e.before, e.after])).toEqual([
      [{ active: false }, { active: true }],
      [{ active: true }, { active: false }],
    ]);
  });

  it("FR-14: reorders inside the category and audits each subcategory that moved", async () => {
    const sub = await limpeza();
    const created = await create(STORE, "Manutenção");
    const response = await ctx.app.inject({
      method: "PUT",
      url: `${URL}/order`,
      payload: { ids: [created.id, sub.id] },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(
      expenseSubcategoryListResponseSchema.parse(response.json()).subcategories.map((s) => s.name),
    ).toEqual(["Manutenção", "Limpeza"]);
    const moves = (await audit()).filter((entry) => entry.action === "update");
    expect(moves).toHaveLength(2);
  });

  it("FR-14: deletes a never-used subcategory and audits it", async () => {
    const created = await create(STORE, "Manutenção");
    const response = await ctx.app.inject({ method: "DELETE", url: `${URL}/${created.id}` });
    expect(response.statusCode).toBe(204);
    expect((await list()).map((s) => s.name)).toEqual(["Limpeza"]);
    const [entry] = await audit();
    expect(entry).toMatchObject({
      action: "delete",
      before: { expenseCategory: STORE, name: "Manutenção" },
      after: null,
    });
  });

  it(`FR-38: blocks deleting a used subcategory and answers ${CATEGORY_IN_USE_CODE}`, async () => {
    const sub = await limpeza();
    await createExpense(ctx, {
      expenseCategoryId: sub.expenseCategoryId,
      expenseSubcategoryId: sub.id,
      amountCents: 5000,
    });
    const response = await ctx.app.inject({ method: "DELETE", url: `${URL}/${sub.id}` });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: EXPENSE_SUBCATEGORY_TEXTS.inUse,
      code: CATEGORY_IN_USE_CODE,
    });
  });
});

describe("FR-38: a Geral category with subcategories", () => {
  it("FR-38: cannot move to the Fornecedores de materiais group", async () => {
    const store = await expenseCategoryId(ctx, STORE);
    const response = await ctx.app.inject({
      method: "PATCH",
      url: `/api/expense-categories/${store}`,
      payload: { group: "suppliers" },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: EXPENSE_SUBCATEGORY_TEXTS.categoryHasSubcategories,
    });
  });

  it("FR-38: an inactive subcategory still blocks the move; without any, the category can move", async () => {
    const sub = await limpeza();
    await patch(sub.id, { active: false });
    const store = await expenseCategoryId(ctx, STORE);
    const blocked = await ctx.app.inject({
      method: "PATCH",
      url: `/api/expense-categories/${store}`,
      payload: { group: "suppliers" },
    });
    expect(blocked.statusCode).toBe(409);

    const diversos = await expenseCategoryId(ctx, "Diversos");
    const moved = await ctx.app.inject({
      method: "PATCH",
      url: `/api/expense-categories/${diversos}`,
      payload: { group: "suppliers" },
    });
    expect(moved.statusCode, moved.body).toBe(200);
  });

  it("FR-14: deleting a never-used Geral category also deletes its subcategories, each audited", async () => {
    const created = await create("Despesas moto", "Pneus");
    const sub = await limpeza();
    const store = await expenseCategoryId(ctx, STORE);
    const response = await ctx.app.inject({
      method: "DELETE",
      url: `/api/expense-categories/${store}`,
    });
    expect(response.statusCode, response.body).toBe(204);
    // Limpeza is gone; Pneus stays, and the order is closed up again (1..n).
    expect(await list()).toEqual([{ ...created, order: 1 }]);
    const [entry] = await audit();
    expect(entry).toMatchObject({
      entityId: String(sub.id),
      action: "delete",
      before: { expenseCategory: STORE, name: "Limpeza" },
    });
  });
});
