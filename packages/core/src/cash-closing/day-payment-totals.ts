import { z } from "zod";
import type { CardMachine, PaymentMethod } from "../payments/payment-methods";
// Type-only: the day report imports the cash-closing schemas, so a value import would be a cycle.
import type { DayMatrix } from "../reports/day-report";
import { saleTotalsSchema, type Sale, type SaleTotals } from "../sales/sales";

/**
 * FR-37: the day's totals per payment method on the closing screen (Fechamento), so the owner
 * can check them against the card machine and bank apps before closing the day. Display only
 * (A-24): nothing is typed, stored, audited or exported.
 */

/** FR-37: the sub-line for sales of a method made without a card machine (e.g. PIX to the bank). */
export const NO_MACHINE_LABEL = "Sem maquininha";

/** A sub-line: one card machine (or none) of a payment method, with gross, fee and net. */
export const dayPaymentMachineSchema = saleTotalsSchema.extend({
  /** null: the "Sem maquininha" sub-line. */
  cardMachineId: z.number().int().nullable(),
  name: z.string(),
  active: z.boolean(),
});
export type DayPaymentMachine = z.infer<typeof dayPaymentMachineSchema>;

/** A line: one payment method, with its machine sub-lines (empty when it has none). */
export const dayPaymentMethodSchema = saleTotalsSchema.extend({
  paymentMethodId: z.number().int(),
  name: z.string(),
  active: z.boolean(),
  machines: z.array(dayPaymentMachineSchema),
});
export type DayPaymentMethod = z.infer<typeof dayPaymentMethodSchema>;

export const dayPaymentTotalsSchema = z.object({
  methods: z.array(dayPaymentMethodSchema),
  /** RN-05: total of the day (= Σ methods). */
  total: saleTotalsSchema,
});
export type DayPaymentTotals = z.infer<typeof dayPaymentTotalsSchema>;

const ZERO: SaleTotals = { grossCents: 0, feeCents: 0, netCents: 0 };

/** Σ of the sales and refunds given, gross, fee and net separately (RN-05). */
function sumOf(sales: readonly Sale[]): SaleTotals {
  return sales.reduce(
    (sum, sale) => ({
      grossCents: sum.grossCents + sale.grossCents,
      feeCents: sum.feeCents + sale.feeCents,
      netCents: sum.netCents + sale.netCents,
    }),
    ZERO,
  );
}

/**
 * FR-37: the machine sub-lines of one method on one day.
 *
 * - Only a method with a sale or refund that day gets sub-lines (a method at R$ 0,00 stays
 *   one line, so the section is short, CS-4), and only if it uses a machine or one of its
 *   sales has one (the method may have stopped using machines after the sale, FR-15).
 * - Every active machine is listed, even at R$ 0,00, so a sale typed on the wrong machine
 *   still shows against that machine's app; inactive machines only when they have sales.
 * - "Sem maquininha" when some of the method's sales have no machine (e.g. PIX to the bank).
 * Every sale of the method falls in exactly one sub-line (a machine with sales is never
 * deleted, FR-15), so they add up to the method.
 */
function machineLines(
  method: PaymentMethod | undefined,
  sales: readonly Sale[],
  machines: readonly CardMachine[],
): DayPaymentMachine[] {
  if (sales.length === 0) return [];
  const usesMachine = method ? method.machineUsage !== "not_applicable" : false;
  if (!usesMachine && sales.every((sale) => sale.cardMachineId === null)) return [];

  const lines: DayPaymentMachine[] = [...machines]
    .sort((a, b) => a.order - b.order || a.id - b.id)
    .map((machine) => {
      const ofMachine = sales.filter((sale) => sale.cardMachineId === machine.id);
      return { machine, ofMachine };
    })
    .filter(({ machine, ofMachine }) => machine.active || ofMachine.length > 0)
    .map(({ machine, ofMachine }) => ({
      cardMachineId: machine.id,
      name: machine.name,
      active: machine.active,
      ...sumOf(ofMachine),
    }));

  const withoutMachine = sales.filter((sale) => sale.cardMachineId === null);
  if (withoutMachine.length > 0) {
    lines.push({
      cardMachineId: null,
      name: NO_MACHINE_LABEL,
      active: true,
      ...sumOf(withoutMachine),
    });
  }
  return lines;
}

/**
 * FR-37 / RN-05: the day's total per payment method, with a sub-line per card machine.
 *
 * The method lines are the columns of the day report's matrix (`buildDayMatrix`, FR-19):
 * every active method, even at R$ 0,00, plus inactive methods with sales that day, in display
 * order, each with Σ (sales + refunds) of the day. So the closing and the day report always
 * show the same totals. `sales` must be the same rows the matrix was built from.
 */
export function buildDayPaymentTotals(input: {
  matrix: DayMatrix;
  methods: readonly PaymentMethod[];
  machines: readonly CardMachine[];
  sales: readonly Sale[];
}): DayPaymentTotals {
  const { matrix } = input;
  const methods = matrix.methods.map((column, index) => {
    const totals = matrix.methodTotals[index] ?? ZERO;
    const ofMethod = input.sales.filter((sale) => sale.paymentMethodId === column.paymentMethodId);
    return {
      paymentMethodId: column.paymentMethodId,
      name: column.name,
      active: column.active,
      grossCents: totals.grossCents,
      feeCents: totals.feeCents,
      netCents: totals.netCents,
      machines: machineLines(
        input.methods.find((method) => method.id === column.paymentMethodId),
        ofMethod,
        input.machines,
      ),
    };
  });
  return { methods, total: matrix.total };
}
