import type { Page } from "@playwright/test";
import { chars, expect, pressKeys, test } from "./fixtures";

/**
 * FR-38 / FR-06 / FR-21 (expense subcategories, RN-17) in the real built app (ADR 0002).
 * Its own month (December 2025) and its own category for a new subcategory ("Chaves"), so the
 * other tests sharing the worker's database never see them.
 */

const MONTH = "2025-12";
const DATE = `${MONTH}-15`;

/** Opens Despesas on DATE, leaving the focus on Valor. */
async function openExpenses(page: Page) {
  await page.goto("/despesas");
  await expect(page.getByLabel("Valor (R$)")).toBeFocused();
  await expect(page.getByRole("option", { name: "Abastecimento moto" })).toBeAttached();
  await page.getByLabel("Data").fill(DATE);
  await page.getByLabel("Valor (R$)").focus();
}

test("FR-06: R$ 50,00 in Despesas gerais (loja) › Limpeza, keyboard only, counts in the month report (RN-17)", async ({
  page,
}) => {
  await openExpenses(page);
  // Valor → Tab → Categoria (type-ahead) → Tab → Subcategoria (type-ahead) → Tab → Meio
  // (digit 2 = PIX) → Enter.
  await pressKeys(page, [...chars("50"), "Tab", ...chars("Despesas g"), "Tab"]);
  await expect(page.getByLabel("Subcategoria")).toBeFocused();
  await pressKeys(page, [...chars("Lim"), "Tab", "2", "Enter"]);

  await expect(page.getByRole("form", { name: "Nova despesa" }).getByRole("status")).toHaveText(
    "Despesa de R$ 50,00 registrada.",
  );
  const row = page.getByRole("table").getByRole("row", { name: /Despesas gerais \(loja\)/ });
  await expect(row).toContainText("Limpeza");
  await expect(row).toContainText("R$ 50,00");

  // A category without subcategories: the keyboard skips the field (NFR-05).
  await pressKeys(page, [...chars("10"), "Tab", ...chars("Abast"), "Tab"]);
  await expect(page.getByLabel("Subcategoria")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /Dinheiro/ })).toBeFocused();

  // FR-21: the category total and the Limpeza subtotal.
  await page.goto(`/relatorios/mes/despesas-gerais?mes=${MONTH}`);
  const table = page.getByRole("table", { name: "Despesas gerais por categoria" });
  // The category's row is named by its drill-down button ("Ver lançamentos de …").
  await expect(
    table.getByRole("row", { name: /lançamentos de Despesas gerais \(loja\)/ }),
  ).toContainText("R$ 50,00");
  await expect(table.getByRole("row", { name: /^Limpeza/ })).toContainText("R$ 50,00");
  await expect(table.getByRole("row", { name: /^Sem subcategoria/ })).toContainText("R$ 0,00");
});

test("FR-38: creates a subcategory in Cadastros › Categorias de despesa and uses it in Despesas", async ({
  page,
}) => {
  await page.goto("/cadastros/categorias-despesa");
  const toggle = page.getByRole("button", { name: "Subcategorias de Chaves" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const field = page.getByLabel("Nova subcategoria em Chaves");
  await expect(field).toBeFocused();
  // keyboard.type, not press: "ó" is not a key name.
  await page.keyboard.type("Cópias de chave");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Renomear Cópias de chave" })).toBeVisible();
  await expect(field).toBeFocused();

  // FR-38: the same name in the same category is blocked (case and accents ignored).
  await page.keyboard.type("copias de CHAVE");
  await page.keyboard.press("Enter");
  await expect(
    page.getByText("Já existe uma subcategoria com esse nome nesta categoria."),
  ).toBeVisible();

  // FR-06: it is offered for Chaves.
  await openExpenses(page);
  await page.getByLabel("Categoria").selectOption({ label: "Chaves" });
  await expect(page.getByLabel("Subcategoria").getByRole("option")).toHaveText([
    "Sem subcategoria",
    "Cópias de chave",
  ]);
});
