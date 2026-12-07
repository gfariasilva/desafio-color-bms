import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditListResponseSchema,
  CASH_CHANGED_CODE,
  DAY_CLOSED_CODE,
  dayInvestmentReserveSchema,
  dayReportResponseSchema,
  monthComparisonSchema,
  monthIncomeResponseSchema,
  monthSummarySchema,
  reopenDayInputSchema,
  settingsResponseSchema,
} from "@color-bms/core";
import { defaultMigrationsFolder } from "../src/db/migrate";
import {
  closeMonth,
  createFee,
  createSale,
  TODAY,
  useSalesApp,
  type SalesContext,
} from "./sales-fixture";
import { closeDayWithCount, getCashClosing, postClose } from "./cash-closing-fixture";

/**
 * FR-36 / RN-16: the investment reserve: the day rate (GET/PUT /api/days/:date/investment-rate),
 * the default rate (FR-33), the rate stamped at the closing (FR-08), and the reserve on the day
 * report (FR-19), the month reports (FR-20, FR-23) and the dashboard (FR-24, RN-10).
 * The clock is 18/11/2026 15:00 in São Paulo.
 */

const ctx = useSalesApp();
const YESTERDAY = "2026-11-17";

function putRate(c: SalesContext, date: string, payload: Record<string, unknown>) {
  return c.app.inject({ method: "PUT", url: `/api/days/${date}/investment-rate`, payload });
}

async function saveRate(c: SalesContext, date: string, ratePpm: number | null) {
  const response = await putRate(c, date, { ratePpm });
  expect(response.statusCode, response.body).toBe(200);
  return dayInvestmentReserveSchema.parse(response.json());
}

async function getRate(c: SalesContext, date: string) {
  const response = await c.app.inject({ method: "GET", url: `/api/days/${date}/investment-rate` });
  expect(response.statusCode, response.body).toBe(200);
  return dayInvestmentReserveSchema.parse(response.json());
}

async function dayReport(c: SalesContext, date: string) {
  const response = await c.app.inject({ method: "GET", url: `/api/days/${date}/report` });
  expect(response.statusCode, response.body).toBe(200);
  return dayReportResponseSchema.parse(response.json());
}

async function monthIncome(c: SalesContext, yearMonth = "2026-11") {
  const response = await c.app.inject({
    method: "GET",
    url: `/api/months/${yearMonth}/reports/income`,
  });
  expect(response.statusCode, response.body).toBe(200);
  return monthIncomeResponseSchema.parse(response.json());
}

async function monthSummary(c: SalesContext, yearMonth = "2026-11") {
  const response = await c.app.inject({
    method: "GET",
    url: `/api/months/${yearMonth}/reports/summary`,
  });
  expect(response.statusCode, response.body).toBe(200);
  return monthSummarySchema.parse(response.json());
}

/** FR-33: changes only the default investment rate. */
async function setDefaultRate(c: SalesContext, ratePpm: number) {
  const current = settingsResponseSchema.parse(
    (await c.app.inject({ method: "GET", url: "/api/settings" })).json(),
  );
  const response = await c.app.inject({
    method: "PUT",
    url: "/api/settings",
    payload: {
      oneDriveFolder: current.oneDriveFolder,
      cashDifferenceLimitCents: current.cashDifferenceLimitCents,
      dueSoonDays: current.dueSoonDays,
      defaultInvestmentRatePpm: ratePpm,
    },
  });
  expect(response.statusCode, response.body).toBe(200);
  return settingsResponseSchema.parse(response.json());
}

/** A cash sale (no fee: net = gross) of `cents` on `date`. */
function cashSale(c: SalesContext, date: string, cents: number) {
  return createSale(c, { date, grossCents: cents, paymentMethodId: c.ids.cash });
}

/** Closes a day whose only movement is cash sales of `cashCents`, with no difference. */
function closeCashDay(c: SalesContext, date: string, cashCents: number, extra = {}) {
  return closeDayWithCount(c, date, {
    openingCashCents: 0,
    countedCashCents: cashCents,
    ...extra,
  });
}

async function dayAuditOf(c: SalesContext, date: string) {
  const response = await c.app.inject({ method: "GET", url: "/api/audit?entity=day" });
  return auditListResponseSchema.parse(response.json()).entries.filter((e) => e.entityId === date);
}

function storedRate(c: SalesContext, date: string) {
  const row = c.connection.sqlite
    .prepare("select investment_rate_ppm as rate from days where date = ?")
    .get(date) as { rate: number | null } | undefined;
  return row?.rate;
}

describe("FR-36: the day's reserve (RN-16)", () => {
  it("FR-36: default 3% and an open day with net R$ 1.000,00 → the day report shows R$ 30,00", async () => {
    await cashSale(ctx, TODAY, 100000);
    const report = await dayReport(ctx, TODAY);
    expect(report.investmentReserve).toEqual({
      date: TODAY,
      netCents: 100000,
      ratePpm: 30000,
      ownRatePpm: null,
      defaultRatePpm: 30000,
      reserveCents: 3000,
      readOnly: null,
    });
    // The closing screen shows the same object (FR-08).
    expect((await getCashClosing(ctx, TODAY)).investmentReserve).toEqual(report.investmentReserve);
    // Reading writes nothing (an open day keeps following the default).
    expect(storedRate(ctx, TODAY)).toBeUndefined();
  });

  it("FR-36: a day with negative net (refunds larger than the sales) has a reserve of R$ 0,00", async () => {
    const sale = await cashSale(ctx, YESTERDAY, 5000);
    // A refund today of yesterday's sale: today's net is −R$ 50,00 (RN-04).
    const refund = await ctx.app.inject({
      method: "POST",
      url: `/api/sales/${sale.id}/refunds`,
      payload: { refundCents: 5000, reason: "Defeito" },
    });
    expect(refund.statusCode, refund.body).toBe(201);
    const reserve = await getRate(ctx, TODAY);
    expect(reserve).toMatchObject({ netCents: -5000, reserveCents: 0 });
  });

  it("FR-36: the day rate changed to 5% → R$ 50,00; the month reserve and saldo change together; audited", async () => {
    await cashSale(ctx, TODAY, 100000);
    const before = await monthSummary(ctx);
    expect(before.investmentReserveCents).toBe(3000);

    const saved = await saveRate(ctx, TODAY, 50000);
    expect(saved).toMatchObject({ ratePpm: 50000, ownRatePpm: 50000, reserveCents: 5000 });
    expect((await dayReport(ctx, TODAY)).investmentReserve.reserveCents).toBe(5000);

    // FR-20 and FR-23 move together: +R$ 20,00 of reserve, −R$ 20,00 of saldo (RN-10).
    expect((await monthIncome(ctx)).investmentReserveCents).toBe(5000);
    const after = await monthSummary(ctx);
    expect(after.investmentReserveCents).toBe(5000);
    expect(after.balanceCents).toBe(before.balanceCents - 2000);

    // FR-18: one audit row, entity day, with the rate before and after.
    const [entry] = await dayAuditOf(ctx, TODAY);
    expect(entry).toMatchObject({
      entity: "day",
      entityId: TODAY,
      action: "update",
      before: { investmentRatePpm: null },
      after: { investmentRatePpm: 50000 },
    });
    // Only the rate: an open day's row is not a closing (A-15).
    expect(
      ctx.connection.sqlite.prepare("select status from days where date = ?").get(TODAY),
    ).toEqual({
      status: "open",
    });
  });

  it("FR-36: null goes back to the default; an unchanged save writes no audit row", async () => {
    await cashSale(ctx, TODAY, 100000);
    await saveRate(ctx, TODAY, 50000);
    await saveRate(ctx, TODAY, 50000);
    expect(await dayAuditOf(ctx, TODAY)).toHaveLength(1);

    const back = await saveRate(ctx, TODAY, null);
    expect(back).toMatchObject({ ratePpm: 30000, ownRatePpm: null, reserveCents: 3000 });
    const [latest] = await dayAuditOf(ctx, TODAY);
    expect(latest).toMatchObject({
      before: { investmentRatePpm: 50000 },
      after: { investmentRatePpm: null },
    });
    // Back to the default again changes nothing.
    await saveRate(ctx, TODAY, null);
    expect(await dayAuditOf(ctx, TODAY)).toHaveLength(2);
  });

  it("FR-36: the default changed to 4% → closed days keep 3%, open days without a rate follow it", async () => {
    await cashSale(ctx, "2026-11-16", 100000);
    await closeCashDay(ctx, "2026-11-16", 100000);
    await cashSale(ctx, YESTERDAY, 100000);
    await cashSale(ctx, TODAY, 100000);
    await saveRate(ctx, TODAY, 50000);

    await setDefaultRate(ctx, 40000);

    expect(await getRate(ctx, "2026-11-16")).toMatchObject({ ratePpm: 30000, reserveCents: 3000 });
    expect(await getRate(ctx, YESTERDAY)).toMatchObject({
      ratePpm: 40000,
      ownRatePpm: null,
      defaultRatePpm: 40000,
      reserveCents: 4000,
    });
    // An open day with its own rate keeps it.
    expect(await getRate(ctx, TODAY)).toMatchObject({ ratePpm: 50000, reserveCents: 5000 });
    expect((await monthIncome(ctx)).investmentReserveCents).toBe(3000 + 4000 + 5000);

    // FR-18: the default is audited as a setting.
    const response = await ctx.app.inject({ method: "GET", url: "/api/audit?entity=setting" });
    const [entry] = auditListResponseSchema.parse(response.json()).entries;
    expect(entry).toMatchObject({
      entityId: "defaultInvestmentRatePpm",
      before: null,
      after: { defaultInvestmentRatePpm: 40000 },
    });
  });

  it("FR-36: a closed day's rate cannot be changed: the owner must reopen the day (FR-09)", async () => {
    await cashSale(ctx, YESTERDAY, 100000);
    await closeCashDay(ctx, YESTERDAY, 100000);
    const response = await putRate(ctx, YESTERDAY, { ratePpm: 50000 });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error: "Dia 17/11/2026 fechado: para mudar a taxa de investimento, é preciso reabrir o dia.",
      code: DAY_CLOSED_CODE,
    });
    expect(storedRate(ctx, YESTERDAY)).toBe(30000);
    expect((await getRate(ctx, YESTERDAY)).readOnly).toBe(
      "Dia 17/11/2026 fechado: para mudar a taxa de investimento, é preciso reabrir o dia.",
    );
  });

  it("RN-14 / RN-15: a closed month and a future day are refused; a bad body is a 400", async () => {
    closeMonth(ctx, "2026-10");
    const closedMonth = await putRate(ctx, "2026-10-10", { ratePpm: 50000 });
    expect(closedMonth.statusCode).toBe(409);
    expect(closedMonth.json().code).toBe(DAY_CLOSED_CODE);

    const future = await putRate(ctx, "2026-11-19", { ratePpm: 50000 });
    expect(future.statusCode).toBe(400);
    expect(future.json().error).toBe(
      "Não é possível mudar a taxa de investimento de um dia futuro.",
    );

    for (const payload of [{ ratePpm: 1_000_001 }, { ratePpm: 1.5 }, {}, { ratePpm: "5" }]) {
      const bad = await putRate(ctx, TODAY, payload);
      expect(bad.statusCode, JSON.stringify(payload)).toBe(400);
    }
    expect(await dayAuditOf(ctx, TODAY)).toHaveLength(0);
  });
});

describe("FR-08: the closing stamps the rate in effect", () => {
  it("FR-08: a day without its own rate is closed with the default (3%), recorded in the audit", async () => {
    await cashSale(ctx, TODAY, 100000);
    const closed = await closeCashDay(ctx, TODAY, 100000);
    expect(storedRate(ctx, TODAY)).toBe(30000);
    expect(closed.investmentReserve).toMatchObject({ ratePpm: 30000, ownRatePpm: 30000 });
    const close = (await dayAuditOf(ctx, TODAY)).find((entry) => entry.action === "close");
    expect(close?.after).toMatchObject({ investmentRatePpm: 30000 });
  });

  it("FR-08: a day with its own rate keeps it at the closing", async () => {
    await cashSale(ctx, TODAY, 100000);
    await saveRate(ctx, TODAY, 50000);
    await closeCashDay(ctx, TODAY, 100000, { investmentRatePpm: 50000 });
    expect(storedRate(ctx, TODAY)).toBe(50000);
  });

  it("FR-08: a closing with a rate other than the one in effect is refused (stale screen)", async () => {
    await cashSale(ctx, TODAY, 100000);
    const response = await postClose(ctx, TODAY, {
      openingCashCents: 0,
      countedCashCents: 100000,
      investmentRatePpm: 50000,
    });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({
      error:
        "A taxa de investimento mudou desde que a tela foi aberta. Confira os valores e feche de novo.",
      code: CASH_CHANGED_CODE,
    });
    expect(storedRate(ctx, TODAY)).toBeUndefined();
  });

  it("FR-09: a reopened day keeps its stamped rate (a new default does not apply); it can then be changed", async () => {
    await cashSale(ctx, YESTERDAY, 100000);
    await closeCashDay(ctx, YESTERDAY, 100000);
    const reopen = await ctx.app.inject({
      method: "POST",
      url: `/api/days/${YESTERDAY}/reopen`,
      payload: reopenDayInputSchema.parse({ reason: "Corrigir taxa" }),
    });
    expect(reopen.statusCode, reopen.body).toBe(200);
    await setDefaultRate(ctx, 40000);
    expect(await getRate(ctx, YESTERDAY)).toMatchObject({ ratePpm: 30000, readOnly: null });
    expect(await saveRate(ctx, YESTERDAY, 50000)).toMatchObject({ reserveCents: 5000 });
  });
});

describe("FR-20 / FR-23 / FR-24: the month reserve and the saldo (RN-10)", () => {
  it("FR-20: with days of different rates, the month reserve = Σ the day reports' reserves", async () => {
    // RN-16 example on the 16th: net R$ 1.234,55 → R$ 37,04 at 3%.
    await cashSale(ctx, "2026-11-16", 123455);
    await closeCashDay(ctx, "2026-11-16", 123455);
    await cashSale(ctx, YESTERDAY, 100000);
    await saveRate(ctx, YESTERDAY, 50000);
    await cashSale(ctx, TODAY, 33333);

    const days = ["2026-11-16", YESTERDAY, TODAY];
    const reserves = await Promise.all(
      days.map(async (date) => (await dayReport(ctx, date)).investmentReserve.reserveCents),
    );
    expect(reserves).toEqual([3704, 5000, 1000]);
    const income = await monthIncome(ctx);
    expect(income.investmentReserveCents).toBe(3704 + 5000 + 1000);
    for (const [index, date] of days.entries()) {
      expect(income.days.find((day) => day.date === date)?.investmentReserveCents).toBe(
        reserves[index],
      );
    }
  });

  it("FR-23: every line equals its report; saldo = entrada − taxas − reserva − despesas", async () => {
    // A credit sale with a fee, so the reserve is on the net (A-20).
    await createFee(ctx, {
      cardMachineId: ctx.ids.pagSeguro,
      installmentsFrom: 1,
      installmentsTo: 1,
    });
    await createSale(ctx, {
      date: TODAY,
      grossCents: 15000,
      paymentMethodId: ctx.ids.credit,
      cardMachineId: ctx.ids.pagSeguro,
      installments: 1,
    });
    const income = await monthIncome(ctx);
    const summary = await monthSummary(ctx);
    expect(summary.investmentReserveCents).toBe(income.investmentReserveCents);
    expect(summary.balanceCents).toBe(
      summary.grossCents -
        summary.feeCents -
        summary.investmentReserveCents -
        summary.totalExpensesCents,
    );
    // RN-16 on the net: R$ 144,31 × 3% = 4,3293 → R$ 4,33 (or R$ 4,50 on a fee-less gross).
    expect(income.total.netCents).toBe(14431);
    expect(summary.investmentReserveCents).toBe(433);
  });

  it("FR-24: the Saldo of this month, of the same days of last month and of the reference subtract the reserve", async () => {
    await cashSale(ctx, "2026-10-05", 100000);
    await cashSale(ctx, "2026-10-25", 100000);
    await cashSale(ctx, TODAY, 200000);
    const response = await ctx.app.inject({
      method: "GET",
      url: "/api/dashboards/month-comparison",
    });
    expect(response.statusCode, response.body).toBe(200);
    const balance = monthComparisonSchema
      .parse(response.json())
      .indicators.find((indicator) => indicator.key === "balance");
    expect(balance).toMatchObject({
      // 01–18/11: R$ 2.000,00 − 3%.
      currentCents: 200000 - 6000,
      // 01–18/10: only the 5th.
      previousCents: 100000 - 3000,
      // The whole of October: its Resumo mensal (FR-23).
      previousMonthTotalCents: (await monthSummary(ctx, "2026-10")).balanceCents,
    });
    expect(balance?.previousMonthTotalCents).toBe(200000 - 6000);
  });
});

describe("A-21: the 0.7.0 migration stamps the closed days with 3%", () => {
  it("A-21: closed days get 30000; open days stay null", () => {
    const sqlite = ctx.connection.sqlite;
    sqlite
      .prepare(
        `insert into days (date, status, closed_at, investment_rate_ppm) values
          ('2026-10-01', 'closed', '2026-10-01T22:00:00.000Z', null),
          ('2026-10-02', 'open', null, null)`,
      )
      .run();
    const migration = fs.readFileSync(
      path.join(defaultMigrationsFolder(), "0022_stamp_closed_days_investment_rate.sql"),
      "utf8",
    );
    sqlite.exec(migration);
    expect(
      sqlite.prepare("select date, investment_rate_ppm as rate from days order by date").all(),
    ).toEqual([
      { date: "2026-10-01", rate: 30000 },
      { date: "2026-10-02", rate: null },
    ]);
  });
});
