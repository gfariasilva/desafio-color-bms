import { z } from "zod";
import { yearMonthSchema } from "../time/year-month";
import type { MonthFixedExpensesReport } from "./month-fixed-expenses";
import type { MonthGeneralExpensesResponse } from "./month-general-expenses";
import type { MonthIncomeResponse } from "./month-income";

/**
 * FR-23: the monthly summary ("Resumo mensal"). Every line is a total of the month reports
 * (FR-20 to FR-22), so the summary always agrees with them (FR-23's acceptance criterion).
 * The monthly spreadsheet (FR-29, #28) builds its "Resumo" sheet from the same data.
 */

/** Response of GET /api/months/:yearMonth/reports/summary (FR-23). */
export const monthSummarySchema = z.object({
  yearMonth: yearMonthSchema("Mês inválido."),
  /** Entrada mensal (bruta), RN-06 (FR-20). */
  grossCents: z.number().int(),
  /** (−) Taxas de maquininha, RN-06 (FR-20). */
  feeCents: z.number().int(),
  /** (−) Reserva para investimentos, RN-16 (= FR-20's). Not an expense (RN-10). */
  investmentReserveCents: z.number().int(),
  /** (−) Total despesas gerais, RN-08 (FR-21). */
  generalExpensesCents: z.number().int(),
  /** (−) Total despesas fixas, RN-09 (FR-22: total pago no mês). */
  fixedExpensesCents: z.number().int(),
  /** RN-10: Total geral de despesas. */
  totalExpensesCents: z.number().int(),
  /** RN-10: Saldo mensal. Negative when the month spent more than it earned. */
  balanceCents: z.number().int(),
});
export type MonthSummary = z.infer<typeof monthSummarySchema>;

/**
 * RN-10 (version 1.1): Total geral de despesas = Despesas gerais + Despesas fixas;
 * Saldo = Entrada (bruta) − Taxas − Reserva para investimentos (RN-16) − Total geral de
 * despesas. The reserve is a calculation, not an expense: it stays out of the total.
 * Used for a whole month (FR-23) and for a range of days (FR-24 dashboard).
 */
export function rn10Totals(totals: {
  grossCents: number;
  feeCents: number;
  investmentReserveCents: number;
  generalExpensesCents: number;
  fixedExpensesCents: number;
}): { totalExpensesCents: number; balanceCents: number } {
  const totalExpensesCents = totals.generalExpensesCents + totals.fixedExpensesCents;
  return {
    totalExpensesCents,
    balanceCents:
      totals.grossCents - totals.feeCents - totals.investmentReserveCents - totalExpensesCents,
  };
}

/**
 * RN-10 for the month (FR-23), from the totals of FR-20, FR-21 and FR-22.
 * Sangrias never enter it (internal movement): none of the three reports includes them.
 */
export function buildMonthSummary(input: {
  income: Pick<MonthIncomeResponse, "yearMonth" | "total" | "investmentReserveCents">;
  generalExpenses: Pick<MonthGeneralExpensesResponse, "totalCents">;
  fixedExpenses: Pick<MonthFixedExpensesReport, "paidTotalCents">;
}): MonthSummary {
  const grossCents = input.income.total.grossCents;
  const feeCents = input.income.total.feeCents;
  const investmentReserveCents = input.income.investmentReserveCents;
  const generalExpensesCents = input.generalExpenses.totalCents;
  const fixedExpensesCents = input.fixedExpenses.paidTotalCents;
  return {
    yearMonth: input.income.yearMonth,
    grossCents,
    feeCents,
    investmentReserveCents,
    generalExpensesCents,
    fixedExpensesCents,
    ...rn10Totals({
      grossCents,
      feeCents,
      investmentReserveCents,
      generalExpensesCents,
      fixedExpensesCents,
    }),
  };
}
