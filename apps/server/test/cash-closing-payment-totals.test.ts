import { describe, expect, it } from "vitest";
import { dayReportResponseSchema } from "@color-bms/core";
import { closeDayWithCount, getCashClosing } from "./cash-closing-fixture";
import { createFee, createSale, TODAY, useSalesApp, type SalesContext } from "./sales-fixture";

const ctx = useSalesApp();
const YESTERDAY = "2026-11-17";

/** Debit fees on both machines (1,99% on PagSeguro, 2,00% on Mercado Pago). */
async function debitFees(c: SalesContext) {
  const debit = { paymentMethodId: c.ids.debit, installmentsFrom: 1, installmentsTo: 1 };
  await createFee(c, { ...debit, cardMachineId: c.ids.pagSeguro, ratePpm: 19900 });
  await createFee(c, { ...debit, cardMachineId: c.ids.mercadoPago, ratePpm: 20000 });
}

/** The FR-37 example: debit R$ 100,00 on PagSeguro and R$ 50,00 on Mercado Pago. */
async function debitDay(c: SalesContext) {
  await debitFees(c);
  await createSale(c, {
    paymentMethodId: c.ids.debit,
    cardMachineId: c.ids.pagSeguro,
    grossCents: 10000,
  });
  await createSale(c, {
    saleCategoryId: c.ids.papelaria,
    paymentMethodId: c.ids.debit,
    cardMachineId: c.ids.mercadoPago,
    grossCents: 5000,
  });
}

async function getReport(date: string) {
  const response = await ctx.app.inject({ method: "GET", url: `/api/days/${date}/report` });
  expect(response.statusCode, response.body).toBe(200);
  return dayReportResponseSchema.parse(response.json());
}

async function auditCount() {
  const response = await ctx.app.inject({ method: "GET", url: "/api/audit" });
  return (response.json() as { entries: unknown[] }).entries.length;
}

describe("FR-37: day totals per payment method on the closing screen", () => {
  it("FR-37: Cartão de débito R$ 150,00 with sub-lines PagSeguro R$ 100,00 and Mercado Pago R$ 50,00", async () => {
    await debitDay(ctx);

    const day = await getCashClosing(ctx, TODAY);
    const debit = day.paymentTotals.methods.find((line) => line.name === "Cartão de débito")!;
    expect(debit.grossCents).toBe(15000);
    // RN-03: 1,99% of R$ 100,00 = R$ 1,99; 2,00% of R$ 50,00 = R$ 1,00.
    expect(debit.feeCents).toBe(299);
    expect(debit.netCents).toBe(14701);
    expect(debit.machines.map((line) => [line.name, line.grossCents])).toEqual([
      ["PagSeguro", 10000],
      ["Mercado Pago", 5000],
    ]);
    // Every active method shows, even at R$ 0,00 (seeded RN-12 list, in display order).
    expect(day.paymentTotals.methods.map((line) => [line.name, line.grossCents])).toEqual([
      ["Dinheiro", 0],
      ["Cartão de débito", 15000],
      ["Cartão de crédito", 0],
      ["PIX/Depósito", 0],
      ["Boleto bancário", 0],
    ]);
    expect(day.paymentTotals.total.grossCents).toBe(15000);
  });

  it("FR-37: method totals equal the day report's (FR-19), refunds included (RN-05)", async () => {
    await debitDay(ctx);
    await createSale(ctx, { paymentMethodId: ctx.ids.pix, grossCents: 800 });
    await createFee(ctx);
    const credit = await createSale(ctx, {
      date: YESTERDAY,
      paymentMethodId: ctx.ids.credit,
      cardMachineId: ctx.ids.mercadoPago,
      installments: 1,
      grossCents: 15000,
    });
    // FR-04: a refund registered today counts today, on the original sale's method and machine.
    const refund = await ctx.app.inject({
      method: "POST",
      url: `/api/sales/${credit.id}/refunds`,
      payload: { refundCents: 5000, reason: "troca" },
    });
    expect(refund.statusCode, refund.body).toBe(201);

    const day = await getCashClosing(ctx, TODAY);
    const report = await getReport(TODAY);
    expect(day.paymentTotals.methods.map((line) => line.paymentMethodId)).toEqual(
      report.matrix.methods.map((column) => column.paymentMethodId),
    );
    expect(
      day.paymentTotals.methods.map(({ grossCents, feeCents, netCents }) => ({
        grossCents,
        feeCents,
        netCents,
      })),
    ).toEqual(report.matrix.methodTotals);
    expect(day.paymentTotals.total).toEqual(report.matrix.total);

    const creditLine = day.paymentTotals.methods.find((line) => line.name === "Cartão de crédito")!;
    // RN-04: −R$ 50,00 at 3,79% → fee −R$ 1,90.
    expect(creditLine).toMatchObject({ grossCents: -5000, feeCents: -190, netCents: -4810 });
    const pix = day.paymentTotals.methods.find((line) => line.name === "PIX/Depósito")!;
    expect(pix.machines.find((line) => line.cardMachineId === null)).toMatchObject({
      name: "Sem maquininha",
      grossCents: 800,
    });
  });

  it("FR-37: a closed day returns the same lines", async () => {
    await debitDay(ctx);
    await createSale(ctx, { grossCents: 2500 });
    const open = await getCashClosing(ctx, TODAY);

    const closed = await closeDayWithCount(ctx, TODAY, {
      openingCashCents: 10000,
      countedCashCents: 12500,
    });
    expect(closed.status).toBe("closed");
    expect(closed.paymentTotals).toEqual(open.paymentTotals);
    expect((await getCashClosing(ctx, TODAY)).paymentTotals).toEqual(open.paymentTotals);
  });

  it("FR-37: reading the totals writes no audit row (A-24: display only)", async () => {
    await debitDay(ctx);
    const before = await auditCount();
    await getCashClosing(ctx, TODAY);
    await getCashClosing(ctx, TODAY);
    expect(await auditCount()).toBe(before);
  });

  it("FR-37: another day's sales do not count", async () => {
    await debitFees(ctx);
    await createSale(ctx, {
      date: YESTERDAY,
      paymentMethodId: ctx.ids.debit,
      cardMachineId: ctx.ids.pagSeguro,
      grossCents: 7000,
    });
    const day = await getCashClosing(ctx, TODAY);
    expect(day.paymentTotals.total.grossCents).toBe(0);
    expect(day.paymentTotals.methods.every((line) => line.machines.length === 0)).toBe(true);
  });
});
