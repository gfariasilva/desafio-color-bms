import { describe, expect, it } from "vitest";
import {
  CASH_CHANGED_CODE,
  DAY_CLOSED_CODE,
  dayOpeningCashSchema,
  monthClosingResponseSchema,
} from "@color-bms/core";
import { closeMonth, createSale, TODAY, useSalesApp, type SalesContext } from "./sales-fixture";
import {
  closeDayWithCount,
  dayAudit,
  getCashClosing,
  getUnclosedDays,
  postClose,
} from "./cash-closing-fixture";

/**
 * FR-35: the opening cash ("saldo inicial do caixa") saved during the day, on Vendas and on
 * Fechamento: GET and PUT /api/days/:date/opening-cash, and how the closing (FR-08) uses it.
 * The clock is 18/11/2026 15:00 in São Paulo.
 */

const ctx = useSalesApp();
const YESTERDAY = "2026-11-17";

function putOpeningCash(c: SalesContext, date: string, payload: Record<string, unknown>) {
  return c.app.inject({ method: "PUT", url: `/api/days/${date}/opening-cash`, payload });
}

async function saveOpeningCash(c: SalesContext, date: string, openingCashCents: number) {
  const response = await putOpeningCash(c, date, { openingCashCents });
  expect(response.statusCode, response.body).toBe(200);
  return dayOpeningCashSchema.parse(response.json());
}

async function getOpeningCash(c: SalesContext, date: string) {
  const response = await c.app.inject({ method: "GET", url: `/api/days/${date}/opening-cash` });
  expect(response.statusCode, response.body).toBe(200);
  return dayOpeningCashSchema.parse(response.json());
}

/** Yesterday closed with R$ 150,00 counted (one R$ 50,00 cash sale on R$ 100,00 opening). */
async function closedYesterday(c: SalesContext) {
  await createSale(c, { date: YESTERDAY, grossCents: 5000 });
  await closeDayWithCount(c, YESTERDAY, { openingCashCents: 10000, countedCashCents: 15000 });
}

describe("FR-35: GET /api/days/:date/opening-cash", () => {
  it("FR-35: with nothing saved, shows the last count as a suggestion, not saved (A-12)", async () => {
    await closedYesterday(ctx);
    expect(await getOpeningCash(ctx, TODAY)).toEqual({
      date: TODAY,
      openingCashCents: null,
      suggestedOpeningCashCents: 15000,
      suggestedFrom: YESTERDAY,
      readOnly: null,
    });
    // Reading writes nothing: the suggestion is never saved without the owner (FR-35).
    const rows = ctx.connection.sqlite.prepare("select * from days where date = ?").all(TODAY);
    expect(rows).toEqual([]);
  });

  it("FR-08: on the first day of use there is no suggestion", async () => {
    expect(await getOpeningCash(ctx, TODAY)).toMatchObject({
      openingCashCents: null,
      suggestedOpeningCashCents: null,
      suggestedFrom: null,
    });
  });

  it("RN-14: on a closed day, the stored value is read-only", async () => {
    await closedYesterday(ctx);
    expect(await getOpeningCash(ctx, YESTERDAY)).toMatchObject({
      openingCashCents: 10000,
      readOnly: "Dia 17/11/2026 fechado: o saldo inicial do caixa não pode ser alterado.",
    });
  });

  it("RN-15: a future date is read-only and a malformed date is refused", async () => {
    expect((await getOpeningCash(ctx, "2026-11-19")).readOnly).toBe(
      "Não é possível salvar o saldo inicial do caixa de um dia futuro.",
    );
    const bad = await ctx.app.inject({ method: "GET", url: "/api/days/2026-13-01/opening-cash" });
    expect(bad.statusCode).toBe(400);
  });
});

describe("FR-35: PUT /api/days/:date/opening-cash", () => {
  it("FR-35: saves R$ 200,00; it shows on the closing and enters the expected cash (RN-07)", async () => {
    await closedYesterday(ctx);
    expect(await saveOpeningCash(ctx, TODAY, 20000)).toMatchObject({
      date: TODAY,
      openingCashCents: 20000,
      suggestedOpeningCashCents: 15000,
      readOnly: null,
    });
    expect(await getOpeningCash(ctx, TODAY)).toMatchObject({ openingCashCents: 20000 });

    await createSale(ctx, { grossCents: 3000 });
    const closing = await getCashClosing(ctx, TODAY);
    expect(closing.openingCash).toMatchObject({ openingCashCents: 20000 });
    const closed = await closeDayWithCount(ctx, TODAY, {
      openingCashCents: 20000,
      countedCashCents: 23000,
      expectedCashCents: 23000,
    });
    expect(closed.closing).toMatchObject({
      openingCashCents: 20000,
      expectedCashCents: 23000,
      differenceCents: 0,
    });
  });

  it("FR-18: each change is audited with before and after; an unchanged save writes no row", async () => {
    await saveOpeningCash(ctx, TODAY, 20000);
    await saveOpeningCash(ctx, TODAY, 25000);
    await saveOpeningCash(ctx, TODAY, 25000);

    const entries = (await dayAudit(ctx)).filter((entry) => entry.action === "update");
    expect(entries).toHaveLength(2);
    // Newest first.
    expect(entries[0]).toMatchObject({
      entity: "day",
      entityId: TODAY,
      before: { openingCashCents: 20000 },
      after: { openingCashCents: 25000 },
    });
    expect(entries[1]).toMatchObject({
      before: { openingCashCents: null },
      after: { openingCashCents: 20000 },
    });
  });

  it("FR-35: a change on Fechamento is the same value Vendas reads (one saved value per day)", async () => {
    await saveOpeningCash(ctx, TODAY, 20000);
    await createSale(ctx);
    expect((await getCashClosing(ctx, TODAY)).openingCash.openingCashCents).toBe(20000);
    await saveOpeningCash(ctx, TODAY, 18000);
    expect((await getOpeningCash(ctx, TODAY)).openingCashCents).toBe(18000);
    expect((await getCashClosing(ctx, TODAY)).openingCash.openingCashCents).toBe(18000);
  });

  it("FR-35: re-closing an earlier day with another count never changes today's saved value", async () => {
    await closedYesterday(ctx);
    await saveOpeningCash(ctx, TODAY, 15000);
    const reopen = await ctx.app.inject({
      method: "POST",
      url: `/api/days/${YESTERDAY}/reopen`,
      payload: { reason: "contagem errada" },
    });
    expect(reopen.statusCode, reopen.body).toBe(200);
    await closeDayWithCount(ctx, YESTERDAY, { openingCashCents: 10000, countedCashCents: 14000 });

    expect(await getOpeningCash(ctx, TODAY)).toMatchObject({
      openingCashCents: 15000,
      suggestedOpeningCashCents: 14000,
      suggestedFrom: YESTERDAY,
    });
  });

  it("RN-15: a future date is refused with 400", async () => {
    const response = await putOpeningCash(ctx, "2026-11-19", { openingCashCents: 1000 });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      error: "Não é possível salvar o saldo inicial do caixa de um dia futuro.",
    });
  });

  it("RN-14: a closed day is refused with 409 day_closed, and nothing changes", async () => {
    await closedYesterday(ctx);
    const response = await putOpeningCash(ctx, YESTERDAY, { openingCashCents: 1000 });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: DAY_CLOSED_CODE });
    expect((await getOpeningCash(ctx, YESTERDAY)).openingCashCents).toBe(10000);
  });

  it("RN-14: a day of a closed month is refused with 409 day_closed", async () => {
    closeMonth(ctx, "2026-10");
    const response = await putOpeningCash(ctx, "2026-10-30", { openingCashCents: 1000 });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      code: DAY_CLOSED_CODE,
      error: "O mês 10/2026 está fechado: o saldo inicial do caixa não pode ser alterado.",
    });
  });

  it("FR-35: a negative or missing value is refused with a pt-BR message", async () => {
    const negative = await putOpeningCash(ctx, TODAY, { openingCashCents: -100 });
    expect(negative.statusCode).toBe(400);
    expect(negative.json()).toEqual({ error: "O valor não pode ser negativo." });
    const missing = await putOpeningCash(ctx, TODAY, {});
    expect(missing.statusCode).toBe(400);
    expect(missing.json()).toEqual({ error: "Informe o saldo inicial do caixa." });
  });
});

describe("A-15: a saved opening cash alone is not movement", () => {
  it("A-15: the day does not need closing and is not listed as unclosed", async () => {
    await saveOpeningCash(ctx, YESTERDAY, 10000);
    expect(await getCashClosing(ctx, YESTERDAY)).toMatchObject({
      hasMovement: false,
      blocked: "Este dia não tem movimento e não precisa ser fechado.",
    });
    expect(await getUnclosedDays(ctx)).toEqual([]);
  });

  it("A-15: the month closing does not list it as a pending day", async () => {
    await saveOpeningCash(ctx, "2026-10-15", 10000);
    const response = await ctx.app.inject({ method: "GET", url: "/api/months/2026-10/closing" });
    expect(response.statusCode, response.body).toBe(200);
    expect(monthClosingResponseSchema.parse(response.json()).pendingDays).toEqual([]);
  });
});

describe("FR-08: the closing uses the saved opening cash", () => {
  it("FR-08: a closing with an opening cash other than the saved one is refused (cash_changed)", async () => {
    await createSale(ctx);
    await saveOpeningCash(ctx, TODAY, 20000);
    const response = await postClose(ctx, TODAY, {
      openingCashCents: 15000,
      countedCashCents: 20000,
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error:
        "O saldo inicial do caixa mudou desde que a tela foi aberta. Confira os valores e feche de novo.",
      code: CASH_CHANGED_CODE,
    });
    expect((await getCashClosing(ctx, TODAY)).status).toBe("open");
  });

  it("FR-08: with nothing saved, the closing stores the value it was given (the suggestion confirmed)", async () => {
    await closedYesterday(ctx);
    await createSale(ctx, { grossCents: 1000 });
    const closed = await closeDayWithCount(ctx, TODAY, {
      openingCashCents: 15000,
      countedCashCents: 16000,
    });
    expect(closed.closing?.openingCashCents).toBe(15000);
    expect(closed.openingCash).toMatchObject({
      openingCashCents: 15000,
      readOnly: "Dia 18/11/2026 fechado: o saldo inicial do caixa não pode ser alterado.",
    });
  });

  it("FR-35: a reopened day keeps the opening cash it was closed with, as saved", async () => {
    await closedYesterday(ctx);
    const reopen = await ctx.app.inject({
      method: "POST",
      url: `/api/days/${YESTERDAY}/reopen`,
      payload: { reason: "venda esquecida" },
    });
    expect(reopen.statusCode, reopen.body).toBe(200);
    expect(await getOpeningCash(ctx, YESTERDAY)).toMatchObject({
      openingCashCents: 10000,
      readOnly: null,
    });
  });
});
