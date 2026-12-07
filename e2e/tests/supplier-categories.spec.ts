import type { ExpenseCategory } from "@color-bms/core";
import { chars, expect, pressKeys, test } from "./fixtures";

/**
 * FR-39 / FR-21 (supplier categories, RN-18) in the real built app (ADR 0002), keyboard-first.
 * Its own month (October 2025) and supplier (Nova Supri), so the other tests sharing the
 * worker's database never depend on them. The other suppliers stay in "Sem categoria", which
 * no other test looks at.
 */

const MONTH = "2025-10";

test("FR-39: creates Toners, puts Nova Supri in it, and FR-21 groups it under Toners", async ({
  page,
  api,
}) => {
  const { categories } = (await (await api.get("/api/expense-categories")).json()) as {
    categories: ExpenseCategory[];
  };
  const novaSupri = categories.find((c) => c.name === "Nova Supri")!.id;
  const created = await api.post("/api/expenses", {
    data: {
      paymentDate: `${MONTH}-08`,
      expenseCategoryId: novaSupri,
      amountCents: 12000,
      paymentMeans: "pix",
    },
  });
  expect(created.status(), await created.text()).toBe(201);

  // Cadastros › Categorias de fornecedores: type the name, Enter, and type the next one.
  await page.goto("/cadastros");
  await page.getByRole("link", { name: /Categorias de fornecedores/ }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { level: 1, name: "Categorias de fornecedores" }),
  ).toBeVisible();
  const field = page.getByLabel("Nova categoria de fornecedor");
  await field.focus();
  await page.keyboard.type("Toners");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Renomear Toners" })).toBeVisible();
  await expect(field).toBeFocused();
  // FR-14: the same name is blocked (case ignored).
  await page.keyboard.type("TONERS");
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Já existe uma categoria de fornecedor com esse nome."),
  ).toBeVisible();

  // Cadastros › Categorias de despesa: Nova Supri's row → Renomear (Enter) → Tab to Grupo →
  // Tab to Categoria de fornecedor (type-ahead) → Enter saves.
  await page.goto("/cadastros/categorias-despesa");
  const row = page.getByRole("row", { name: /Nova Supri/ });
  await expect(row.getByRole("cell", { name: "—" })).toBeVisible();
  await page.getByRole("button", { name: "Renomear Nova Supri" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Novo nome de Nova Supri")).toBeFocused();
  await pressKeys(page, ["Tab", "Tab"]);
  const select = page.getByLabel("Categoria de fornecedor de Nova Supri");
  await expect(select).toBeFocused();
  await pressKeys(page, chars("Ton"));
  await expect(select).toHaveValue(/\d+/);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Novo nome de Nova Supri")).toHaveCount(0);
  await expect(row.getByRole("cell", { name: "Toners" })).toBeVisible();

  // FR-21: Nova Supri inside Toners, with the Toners subtotal; the others in Sem categoria.
  await page.goto(`/relatorios/mes/despesas-gerais?mes=${MONTH}`);
  const table = page.getByRole("table", { name: "Despesas gerais por categoria" });
  await expect(table.getByRole("row", { name: /^Toners/ })).toContainText("R$ 120,00");
  await expect(table.getByRole("row", { name: /lançamentos de Nova Supri/ })).toContainText(
    "R$ 120,00",
  );
  await expect(table.getByRole("row", { name: /^Sem categoria/ })).toContainText("R$ 0,00");
  await expect(page.getByTestId("suppliers-subtotal")).toHaveText("R$ 120,00");
});
