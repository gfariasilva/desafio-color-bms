import { describe, expect, it } from "vitest";
import {
  auditListResponseSchema,
  CATEGORY_IN_USE_CODE,
  CATEGORY_TEXTS,
  expenseCategoryListResponseSchema,
  expenseCategorySchema,
  monthGeneralExpensesResponseSchema,
  SUPPLIER_CATEGORY_TEXTS,
  supplierCategoryListResponseSchema,
  supplierCategorySchema,
  type AuditEntity,
} from "@color-bms/core";
import { createExpense, expenseCategoryId } from "./expenses-fixture";
import { NOW, useSalesApp } from "./sales-fixture";

/**
 * FR-39 / RN-18: supplier categories ("categorias de fornecedores"), managed with the FR-14
 * list rules through /api/supplier-categories, and the "Categoria" of each supplier (an expense
 * category of the Fornecedores de materiais group). FR-21 groups the suppliers by it.
 * Every write is audited (FR-18).
 */

const ctx = useSalesApp();
const URL = "/api/supplier-categories";

async function list(query = "") {
  const response = await ctx.app.inject({ method: "GET", url: `${URL}${query}` });
  expect(response.statusCode, response.body).toBe(200);
  return supplierCategoryListResponseSchema.parse(response.json()).categories;
}

function post(payload: Record<string, unknown>) {
  return ctx.app.inject({ method: "POST", url: URL, payload });
}

function patch(id: number, payload: Record<string, unknown>) {
  return ctx.app.inject({ method: "PATCH", url: `${URL}/${id}`, payload });
}

async function create(name: string) {
  const response = await post({ name });
  expect(response.statusCode, response.body).toBe(201);
  return supplierCategorySchema.parse(response.json());
}

function patchExpenseCategory(id: number, payload: Record<string, unknown>) {
  return ctx.app.inject({ method: "PATCH", url: `/api/expense-categories/${id}`, payload });
}

/** Sets a supplier's category (null clears it) and returns the updated expense category. */
async function setSupplierCategory(supplierName: string, supplierCategoryId: number | null) {
  const response = await patchExpenseCategory(await expenseCategoryId(ctx, supplierName), {
    supplierCategoryId,
  });
  expect(response.statusCode, response.body).toBe(200);
  return expenseCategorySchema.parse(response.json());
}

async function audit(entity: AuditEntity) {
  const response = await ctx.app.inject({ method: "GET", url: `/api/audit?entity=${entity}` });
  return auditListResponseSchema.parse(response.json()).entries;
}

async function getGeneralExpenses(yearMonth: string) {
  const response = await ctx.app.inject({
    method: "GET",
    url: `/api/months/${yearMonth}/reports/general-expenses`,
  });
  expect(response.statusCode, response.body).toBe(200);
  return monthGeneralExpensesResponseSchema.parse(response.json());
}

/** The FR-21 supplier blocks as [name, subtotal, supplier names]. */
async function supplierBlocks(yearMonth: string) {
  const report = await getGeneralExpenses(yearMonth);
  const nameOf = new Map(report.suppliers.categories.map((c) => [c.expenseCategoryId, c.name]));
  return {
    report,
    blocks: report.suppliers.supplierCategories.map((block) => [
      block.name,
      block.subtotalCents,
      block.expenseCategoryIds.map((id) => nameOf.get(id)),
    ]),
  };
}

const ALL_SUPPLIERS = [
  "Casa Forte",
  "Nova Supri",
  "Canal Verde",
  "Jandaia",
  "Kalunga",
  "Suzano",
  "Outros fornecedores",
];

describe("RN-12 (1.1): no supplier category is seeded (Q-12)", () => {
  it("RN-12: the list starts empty and every supplier has no category", async () => {
    expect(await list()).toEqual([]);
    const response = await ctx.app.inject({ method: "GET", url: "/api/expense-categories" });
    const categories = expenseCategoryListResponseSchema.parse(response.json()).categories;
    expect(categories.every((category) => category.supplierCategoryId === null)).toBe(true);
  });
});

describe("FR-39: manage supplier categories (FR-14 rules)", () => {
  it("FR-39: creates a category at the end, active, audited", async () => {
    await create("Papelaria");
    const toners = await create("Toners");
    expect(toners).toEqual({ id: expect.any(Number), name: "Toners", order: 2, active: true });
    expect((await list("?active=true")).map((c) => c.name)).toEqual(["Papelaria", "Toners"]);

    const [entry] = await audit("supplier_category");
    expect(entry).toMatchObject({
      entity: "supplier_category",
      entityId: String(toners.id),
      action: "create",
      at: NOW.toISOString(),
      before: null,
      after: { name: "Toners", order: 2, active: true },
    });
  });

  it("FR-14: blocks a name already used, ignoring case and accents (create and rename)", async () => {
    await create("Papelaria");
    const toners = await create("Toners");
    const duplicate = await post({ name: "PAPELÁRIA" });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json()).toEqual({ error: CATEGORY_TEXTS.supplier_category.duplicate });
    const clash = await patch(toners.id, { name: "papelaria" });
    expect(clash.statusCode).toBe(409);
    // The same name in another list is fine: "Papelaria" is also a sale tab.
    expect((await patch(toners.id, { name: "TONERS" })).statusCode).toBe(200);
  });

  it('RN-18: "Sem categoria" is reserved for the report line', async () => {
    const response = await post({ name: "sem categoria" });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: SUPPLIER_CATEGORY_TEXTS.reservedName });
  });

  it("FR-14: deactivates (hidden from ?active=true) and reactivates, audited", async () => {
    const toners = await create("Toners");
    expect((await patch(toners.id, { active: false })).statusCode).toBe(200);
    expect(await list("?active=true")).toEqual([]);
    expect((await list()).map((c) => [c.name, c.active])).toEqual([["Toners", false]]);
    expect((await patch(toners.id, { active: true })).statusCode).toBe(200);
    const entries = await audit("supplier_category");
    expect(entries.slice(0, 2).map((e) => [e.before, e.after])).toEqual([
      [{ active: false }, { active: true }],
      [{ active: true }, { active: false }],
    ]);
  });

  it("FR-14: reorders and audits each category that moved", async () => {
    const paper = await create("Papelaria");
    const toners = await create("Toners");
    const response = await ctx.app.inject({
      method: "PUT",
      url: `${URL}/order`,
      payload: { ids: [toners.id, paper.id] },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(
      supplierCategoryListResponseSchema.parse(response.json()).categories.map((c) => c.name),
    ).toEqual(["Toners", "Papelaria"]);
    const moves = (await audit("supplier_category")).filter((e) => e.action === "update");
    expect(moves).toHaveLength(2);
  });

  it("FR-14: deletes a never-used category, audited, keeping the order 1..n", async () => {
    const paper = await create("Papelaria");
    await create("Toners");
    const response = await ctx.app.inject({ method: "DELETE", url: `${URL}/${paper.id}` });
    expect(response.statusCode).toBe(204);
    expect((await list()).map((c) => [c.name, c.order])).toEqual([["Toners", 1]]);
    const [entry] = await audit("supplier_category");
    expect(entry).toMatchObject({ action: "delete", before: { name: "Papelaria" }, after: null });
  });

  it("FR-39: blocks deleting a category used by a supplier and offers deactivating", async () => {
    const toners = await create("Toners");
    await setSupplierCategory("Casa Forte", toners.id);
    const response = await ctx.app.inject({ method: "DELETE", url: `${URL}/${toners.id}` });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: CATEGORY_TEXTS.supplier_category.inUse,
      code: CATEGORY_IN_USE_CODE,
    });
    // Desativar works, and the supplier keeps its (now inactive) category.
    expect((await patch(toners.id, { active: false })).statusCode).toBe(200);
    const response2 = await ctx.app.inject({ method: "GET", url: "/api/expense-categories" });
    const casaForte = expenseCategoryListResponseSchema
      .parse(response2.json())
      .categories.find((c) => c.name === "Casa Forte")!;
    expect(casaForte.supplierCategoryId).toBe(toners.id);
  });

  it("FR-14: answers 404 for an unknown category", async () => {
    const response = await patch(9999, { name: "X" });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: CATEGORY_TEXTS.supplier_category.notFound });
  });
});

describe("FR-39 / RN-18: the Categoria of a supplier", () => {
  it("FR-39: sets a supplier's category, audited on the expense category by name", async () => {
    const toners = await create("Toners");
    const updated = await setSupplierCategory("Casa Forte", toners.id);
    expect(updated).toMatchObject({ name: "Casa Forte", supplierCategoryId: toners.id });

    const [entry] = await audit("expense_category");
    expect(entry).toMatchObject({
      action: "update",
      entityId: String(updated.id),
      before: { supplierCategory: null },
      after: { supplierCategory: "Toners" },
    });
    // Clearing it is audited too; setting the same value again writes nothing.
    await setSupplierCategory("Casa Forte", toners.id);
    await setSupplierCategory("Casa Forte", null);
    const entries = await audit("expense_category");
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      before: { supplierCategory: "Toners" },
      after: { supplierCategory: null },
    });
  });

  it("RN-18: only suppliers have a supplier category (a Geral category is refused)", async () => {
    const toners = await create("Toners");
    const response = await patchExpenseCategory(await expenseCategoryId(ctx, "Diversos"), {
      supplierCategoryId: toners.id,
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: SUPPLIER_CATEGORY_TEXTS.onlySuppliers });
  });

  it("RN-18: an unknown or inactive supplier category is refused; a supplier keeps its own inactive one", async () => {
    const toners = await create("Toners");
    const paper = await create("Papelaria");
    const kalunga = await expenseCategoryId(ctx, "Kalunga");
    const unknown = await patchExpenseCategory(kalunga, { supplierCategoryId: 9999 });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toEqual({ error: SUPPLIER_CATEGORY_TEXTS.notActive });

    await setSupplierCategory("Kalunga", toners.id);
    await patch(toners.id, { active: false });
    await patch(paper.id, { active: false });
    const inactive = await patchExpenseCategory(kalunga, { supplierCategoryId: paper.id });
    expect(inactive.statusCode).toBe(400);
    expect(inactive.json()).toEqual({ error: SUPPLIER_CATEGORY_TEXTS.notActive });

    // A rename that sends its current, now inactive, category again is accepted.
    const renamed = await patchExpenseCategory(kalunga, {
      name: "Kalunga SP",
      supplierCategoryId: toners.id,
    });
    expect(renamed.statusCode, renamed.body).toBe(200);
    expect(expenseCategorySchema.parse(renamed.json()).supplierCategoryId).toBe(toners.id);
  });

  it("FR-39: moving a supplier to Geral clears its category, and the audit records it", async () => {
    const toners = await create("Toners");
    await setSupplierCategory("Casa Forte", toners.id);
    const casaForte = await expenseCategoryId(ctx, "Casa Forte");
    const response = await patchExpenseCategory(casaForte, { group: "general" });
    expect(response.statusCode, response.body).toBe(200);
    expect(expenseCategorySchema.parse(response.json())).toMatchObject({
      group: "general",
      supplierCategoryId: null,
    });
    const [entry] = await audit("expense_category");
    expect(entry).toMatchObject({
      before: { group: "suppliers", supplierCategory: "Toners" },
      after: { group: "general", supplierCategory: null },
    });
    // Toners is no longer used: it can be deleted.
    const deleted = await ctx.app.inject({ method: "DELETE", url: `${URL}/${toners.id}` });
    expect(deleted.statusCode).toBe(204);
  });

  it("FR-39: a Geral category can move to Fornecedores and get a category in one change", async () => {
    const toners = await create("Toners");
    const diversos = await expenseCategoryId(ctx, "Diversos");
    const response = await patchExpenseCategory(diversos, {
      group: "suppliers",
      supplierCategoryId: toners.id,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(expenseCategorySchema.parse(response.json())).toMatchObject({
      group: "suppliers",
      supplierCategoryId: toners.id,
    });
  });

  it("FR-18: a Geral category's audit snapshot has no supplier category (RN-18)", async () => {
    const created = await ctx.app.inject({
      method: "POST",
      url: "/api/expense-categories",
      payload: { name: "Lanche", group: "general" },
    });
    expect(created.statusCode, created.body).toBe(201);
    const [entry] = await audit("expense_category");
    expect(entry?.action).toBe("create");
    expect(entry?.after).toEqual({ name: "Lanche", group: "general", order: 16, active: true });
  });

  it("RN-18: the database refuses a supplier category on a Geral category", async () => {
    const toners = await create("Toners");
    const diversos = await expenseCategoryId(ctx, "Diversos");
    expect(() =>
      ctx.connection.sqlite
        .prepare("update expense_categories set supplier_category_id = ? where id = ?")
        .run(toners.id, diversos),
    ).toThrow(/only suppliers have a supplier category/);
  });

  it("FR-14: deleting a never-used supplier with a category is audited with its category", async () => {
    const toners = await create("Toners");
    const created = await ctx.app.inject({
      method: "POST",
      url: "/api/expense-categories",
      payload: { name: "Fornecedor novo", group: "suppliers" },
    });
    const id = expenseCategorySchema.parse(created.json()).id;
    await setSupplierCategory("Fornecedor novo", toners.id);
    const response = await ctx.app.inject({
      method: "DELETE",
      url: `/api/expense-categories/${id}`,
    });
    expect(response.statusCode).toBe(204);
    const [entry] = await audit("expense_category");
    expect(entry).toMatchObject({
      action: "delete",
      before: { name: "Fornecedor novo", group: "suppliers", supplierCategory: "Toners" },
    });
  });
});

describe("FR-21 / RN-18: the month report groups suppliers by category", () => {
  async function octoberExpenses() {
    await createExpense(ctx, {
      paymentDate: "2026-10-05",
      expenseCategoryId: await expenseCategoryId(ctx, "Casa Forte"),
      amountCents: 12345,
      paymentMeans: "pix",
    });
    await createExpense(ctx, {
      paymentDate: "2026-10-12",
      expenseCategoryId: await expenseCategoryId(ctx, "Kalunga"),
      amountCents: 30000,
      paymentMeans: "pix",
    });
    // A Geral expense with a subcategory: RN-17 and RN-18 checked together (FR-21).
    await createExpense(ctx, {
      paymentDate: "2026-10-13",
      expenseCategoryId: await expenseCategoryId(ctx, "Despesas gerais (loja)"),
      amountCents: 5000,
      paymentMeans: "pix",
    });
  }

  it("FR-39: Casa Forte in Toners shows under Toners with the Toners subtotal", async () => {
    await octoberExpenses();
    const toners = await create("Toners");
    await setSupplierCategory("Casa Forte", toners.id);
    const { blocks } = await supplierBlocks("2026-10");
    expect(blocks).toEqual([
      ["Toners", 12345, ["Casa Forte"]],
      ["Sem categoria", 30000, ALL_SUPPLIERS.filter((name) => name !== "Casa Forte")],
    ]);
  });

  it("FR-39: a supplier without a category is in Sem categoria", async () => {
    await octoberExpenses();
    await create("Toners");
    const { blocks } = await supplierBlocks("2026-10");
    expect(blocks).toEqual([
      ["Toners", 0, []],
      ["Sem categoria", 42345, ALL_SUPPLIERS],
    ]);
  });

  it("FR-21: without any supplier category, the suppliers stay a flat list", async () => {
    await octoberExpenses();
    const report = await getGeneralExpenses("2026-10");
    expect(report.suppliers.supplierCategories).toEqual([]);
    expect(report.suppliers.subtotalCents).toBe(42345);
  });

  it("FR-39: changing a supplier's category regroups its past months; totals do not change", async () => {
    await octoberExpenses();
    const toners = await create("Toners");
    const paper = await create("Papelaria");
    await setSupplierCategory("Kalunga", paper.id);
    const before = await supplierBlocks("2026-10");

    await setSupplierCategory("Kalunga", toners.id);
    const after = await supplierBlocks("2026-10");
    expect(after.blocks.slice(0, 2)).toEqual([
      ["Toners", 30000, ["Kalunga"]],
      ["Papelaria", 0, []],
    ]);
    expect(before.blocks.slice(0, 2)).toEqual([
      ["Toners", 0, []],
      ["Papelaria", 30000, ["Kalunga"]],
    ]);
    expect(after.report.suppliers.subtotalCents).toBe(before.report.suppliers.subtotalCents);
    expect(after.report.totalCents).toBe(before.report.totalCents);
  });

  it("FR-21: Σ subcategories = each category's total and Σ supplier categories = the subtotal", async () => {
    await octoberExpenses();
    const toners = await create("Toners");
    await setSupplierCategory("Casa Forte", toners.id);
    const report = await getGeneralExpenses("2026-10");
    for (const category of report.general.categories) {
      if (category.subcategories.length === 0) continue;
      const sum = category.subcategories.reduce((total, s) => total + s.totalCents, 0);
      expect(sum).toBe(category.totalCents);
    }
    const store = report.general.categories.find((c) => c.name === "Despesas gerais (loja)")!;
    expect(store.subcategories.map((s) => [s.name, s.totalCents])).toEqual([
      ["Limpeza", 0],
      ["Sem subcategoria", 5000],
    ]);
    const sum = report.suppliers.supplierCategories.reduce((t, c) => t + c.subtotalCents, 0);
    expect(sum).toBe(report.suppliers.subtotalCents);
    expect(report.totalCents).toBe(47345);
  });
});
