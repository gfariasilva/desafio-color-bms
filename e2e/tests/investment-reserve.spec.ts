import { formatCents } from "@color-bms/core";
import { chars, expect, pressKeys, test } from "./fixtures";

/**
 * FR-36 / RN-16: the investment reserve in the real built app (ADR 0002): the day rate changed
 * on Fechamento by keyboard, the reserve on the day report and the Resumo mensal (RN-10), and
 * the rate stamped and locked by the closing (FR-08, RN-14). The test uses its own month
 * (09/2025), so no other test in the worker adds to its totals. The default rate (Configurações)
 * is left alone: other tests in the worker read it.
 */

const DATE = "2025-09-15";

test("FR-36: the day rate changed to 5% on Fechamento shows on the reports and is kept by the closing", async ({
  page,
  api,
  catalog,
}) => {
  // A cash sale of R$ 1.000,00: net R$ 1.000,00 (no fee).
  const sale = await api.post("/api/sales", {
    data: {
      date: DATE,
      saleCategoryId: catalog.tab("Toner"),
      paymentMethodId: catalog.method("Dinheiro"),
      grossCents: 100000,
    },
  });
  expect(sale.status(), await sale.text()).toBe(201);

  // Fechamento: 3% by default → R$ 30,00; the closing keeps the focus (CS-4).
  await page.goto(`/fechamento?data=${DATE}`);
  await expect(page.getByLabel("Saldo inicial do caixa (R$)")).toBeFocused();
  await expect(page.getByText("Reserva para investimentos (3%)")).toBeVisible();
  await expect(page.getByTestId("investment-reserve")).toHaveText("R$ 30,00");

  // The rate field: 5, Enter → R$ 50,00.
  const rate = page.getByLabel("Taxa do dia (%)");
  await rate.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await pressKeys(page, [...chars("5"), "Enter"]);
  await expect(page.getByTestId("investment-reserve")).toHaveText("R$ 50,00");
  await expect(page.getByText("Reserva para investimentos (5%)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Usar taxa padrão (3%)" })).toBeVisible();

  // FR-19: the day report; FR-23: the Resumo mensal, with the Saldo net of the reserve.
  await page.goto(`/relatorios/dia?data=${DATE}`);
  await expect(page.getByText("Reserva para investimentos (5%)")).toBeVisible();
  await expect(page.getByTestId("day-investment-reserve")).toHaveText("R$ 50,00");
  await page.goto("/relatorios/mes/resumo?mes=2025-09");
  await expect(page.getByTestId("summary-investment-reserve")).toHaveText("R$ 50,00");
  // Fixed expenses of 09/2025 may exist (generated): the Saldo follows RN-10 either way.
  const summary = (await (await api.get("/api/months/2025-09/reports/summary")).json()) as {
    grossCents: number;
    feeCents: number;
    investmentReserveCents: number;
    totalExpensesCents: number;
    balanceCents: number;
  };
  expect(summary.investmentReserveCents).toBe(5000);
  expect(summary.balanceCents).toBe(
    summary.grossCents -
      summary.feeCents -
      summary.investmentReserveCents -
      summary.totalExpensesCents,
  );
  await expect(page.getByTestId("summary-balance")).toHaveText(formatCents(summary.balanceCents));

  // FR-08: close the day by keyboard (Saldo inicial 0 → Tab → contado 1.000 → Enter), waiting
  // for the screen like cash-closing.spec (the Tab saves the opening cash, FR-35).
  await page.goto(`/fechamento?data=${DATE}`);
  await expect(page.getByLabel("Saldo inicial do caixa (R$)")).toBeFocused();
  await pressKeys(page, [...chars("0"), "Tab", ...chars("1000")]);
  await expect(page.getByTestId("expected-cash")).toHaveText("R$ 1.000,00");
  await expect(page.getByTestId("difference")).toHaveText("Sem diferença");
  await page.keyboard.press("Enter");
  const daySection = page.getByRole("region", { name: "Fechamento de caixa" });
  await expect(daySection.getByRole("status")).toHaveText("Dia 15/09/2025 fechado.");

  // RN-14: the rate is now read-only and stays 5%.
  await expect(page.getByLabel("Taxa do dia (%)")).toHaveCount(0);
  await expect(page.getByText(/é preciso reabrir o dia/)).toBeVisible();
  await expect(page.getByTestId("investment-reserve")).toHaveText("R$ 50,00");
  const refused = await api.put(`/api/days/${DATE}/investment-rate`, { data: { ratePpm: 30000 } });
  expect(refused.status()).toBe(409);
});
