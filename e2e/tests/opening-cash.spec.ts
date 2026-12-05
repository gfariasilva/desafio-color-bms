import type { APIRequestContext } from "@playwright/test";
import { chars, expect, pressKeys, test, type Catalog } from "./fixtures";

/**
 * FR-35: the opening cash ("saldo inicial do caixa") saved during the day, on Vendas and on
 * Fechamento, in the real built app, keyboard only after each page loads (ADR 0002). The test
 * uses its own past dates (11/11 and 12/11/2026), so other tests in the worker never touch them.
 */

const LABEL = "Saldo inicial do caixa (R$)";

async function post(api: APIRequestContext, url: string, data: unknown, status = 201) {
  const response = await api.post(url, { data });
  expect(response.status(), await response.text()).toBe(status);
}

async function cashSale(api: APIRequestContext, catalog: Catalog, date: string, cents: number) {
  await post(api, "/api/sales", {
    date,
    saleCategoryId: catalog.tab("Toner"),
    paymentMethodId: catalog.method("Dinheiro"),
    grossCents: cents,
  });
}

test("FR-35: saved on Vendas, changed on Fechamento, used by the closing and then read-only", async ({
  page,
  api,
  catalog,
}) => {
  const previous = "2026-11-11";
  const date = "2026-11-12";
  // The previous day closed with R$ 150,00 counted: the suggestion for 12/11 (A-12).
  await cashSale(api, catalog, previous, 2500);
  await post(
    api,
    `/api/days/${previous}/close`,
    { openingCashCents: 12500, countedCashCents: 15000 },
    200,
  );
  await cashSale(api, catalog, date, 3000);

  // Vendas: the suggestion, not saved; focus stays on Valor (CS-2).
  await page.goto(`/vendas?data=${date}`);
  const value = page.getByLabel("Valor (R$)");
  await expect(value).toBeFocused();
  const salesField = page.getByLabel(LABEL);
  await expect(salesField).toHaveValue("150,00");
  await expect(page.getByText("sugerido do fechamento de 11/11")).toBeVisible();

  // Shift+Tab back past Data (one stop per date part in Chromium) to the Saldo inicial, 200,
  // Enter: saved, shown in reais, and focus returns to Valor.
  for (let presses = 0; presses < 6; presses++) {
    if (await salesField.evaluate((field) => field === document.activeElement)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await expect(salesField).toBeFocused();
  await pressKeys(page, [...chars("200"), "Enter"]);
  await expect(page.getByRole("button", { name: LABEL })).toHaveText("R$ 200,00");
  await expect(value).toBeFocused();

  // Fechamento: the same value, in RN-07 (200,00 + 30,00 = 230,00), and the hint that it
  // differs from the last count.
  await page.goto(`/fechamento?data=${date}`);
  const closingField = page.getByLabel(LABEL);
  await expect(closingField).toBeFocused();
  await expect(closingField).toHaveText("R$ 200,00");
  await expect(page.getByTestId("expected-cash")).toHaveText("R$ 230,00");
  await expect(
    page.getByText("Diferente do dinheiro contado no fechamento de 11/11/2026 (R$ 150,00)."),
  ).toBeVisible();

  // F2 → 180 → Enter saves it and moves to Dinheiro contado → 210 → Enter closes.
  await page.keyboard.press("F2");
  await expect(page.getByRole("textbox", { name: LABEL })).toBeFocused();
  await pressKeys(page, [...chars("180"), "Enter"]);
  await expect(page.getByLabel("Dinheiro contado (R$)")).toBeFocused();
  await expect(page.getByTestId("expected-cash")).toHaveText("R$ 210,00");
  await pressKeys(page, [...chars("210"), "Enter"]);
  const daySection = page.getByRole("region", { name: "Fechamento de caixa" });
  await expect(daySection.getByRole("status")).toHaveText("Dia 12/11/2026 fechado.");
  await expect(page.getByTestId("opening-cash")).toHaveText("R$ 180,00");

  // FR-18: each change is in the audit log with before and after.
  const audit = (await (await api.get("/api/audit?entity=day&action=update")).json()) as {
    entries: { entityId: string; before: unknown; after: unknown }[];
  };
  expect(
    audit.entries
      .filter((entry) => entry.entityId === date)
      .map((entry) => [entry.before, entry.after]),
  ).toEqual([
    [{ openingCashCents: 20000 }, { openingCashCents: 18000 }],
    [{ openingCashCents: null }, { openingCashCents: 20000 }],
  ]);

  // RN-14: on the closed day, Vendas shows it read-only.
  await page.goto(`/vendas?data=${date}`);
  await expect(page.getByLabel(LABEL)).toHaveValue(/R\$\s180,00/);
  await expect(page.getByLabel(LABEL)).not.toBeEditable();
  await expect(page.getByRole("button", { name: LABEL })).toHaveCount(0);
});
