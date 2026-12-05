import { describe, expect, it } from "vitest";
import type { SaleCategory } from "../catalog/categories";
import type { CardMachine, MachineUsage, PaymentMethod } from "../payments/payment-methods";
import { buildDayMatrix } from "../reports/day-report";
import type { Sale } from "../sales/sales";
import { buildDayPaymentTotals, NO_MACHINE_LABEL } from "./day-payment-totals";

const tabs: SaleCategory[] = [
  { id: 1, name: "Toner", order: 1, active: true },
  { id: 2, name: "Papelaria", order: 2, active: true },
];

function method(
  id: number,
  name: string,
  order: number,
  machineUsage: MachineUsage,
  active = true,
): PaymentMethod {
  return { id, name, order, active, machineUsage, allowsInstallments: false };
}

const DINHEIRO = 10;
const DEBITO = 11;
const CREDITO = 12;
const PIX = 13;
const CHEQUE = 14;

const methods: PaymentMethod[] = [
  method(DINHEIRO, "Dinheiro", 1, "not_applicable"),
  method(DEBITO, "Cartão de débito", 2, "required"),
  method(CREDITO, "Cartão de crédito", 3, "required"),
  method(PIX, "PIX/Depósito", 4, "optional"),
  method(CHEQUE, "Cheque", 5, "not_applicable", false),
];

const PAGSEGURO = 20;
const MERCADO_PAGO = 21;
const STONE = 22;

const machines: CardMachine[] = [
  { id: MERCADO_PAGO, name: "Mercado Pago", order: 2, active: true },
  { id: PAGSEGURO, name: "PagSeguro", order: 1, active: true },
  { id: STONE, name: "Stone", order: 3, active: false },
];

let nextId = 1;
function sale(
  methodId: number,
  machineId: number | null,
  grossCents: number,
  feeCents = 0,
  options: { tabId?: number; type?: Sale["type"] } = {},
): Sale {
  const tabId = options.tabId ?? 1;
  return {
    id: nextId++,
    date: "2026-12-04",
    createdAt: "2026-12-04T13:00:00.000Z",
    type: options.type ?? "sale",
    saleCategoryId: tabId,
    saleCategoryName: tabs.find((tab) => tab.id === tabId)!.name,
    paymentMethodId: methodId,
    paymentMethodName: methods.find((m) => m.id === methodId)!.name,
    cardMachineId: machineId,
    cardMachineName: machines.find((m) => m.id === machineId)?.name ?? null,
    installments: null,
    grossCents,
    feeRatePpm: 0,
    feeCents,
    netCents: grossCents - feeCents,
    note: null,
    originalSaleId: null,
    originalSaleDate: null,
    reason: null,
    refundedCents: 0,
  };
}

function totalsOf(sales: Sale[]) {
  return buildDayPaymentTotals({
    matrix: buildDayMatrix({ tabs, methods, sales }),
    methods,
    machines,
    sales,
  });
}

/** Only the three values of a line, for short assertions. */
function values(line: { grossCents: number; feeCents: number; netCents: number }) {
  return { grossCents: line.grossCents, feeCents: line.feeCents, netCents: line.netCents };
}

describe("FR-37: day totals per payment method on the closing screen", () => {
  it("FR-37: Cartão de débito R$ 150,00 with sub-lines PagSeguro R$ 100,00 and Mercado Pago R$ 50,00", () => {
    const totals = totalsOf([
      sale(DEBITO, PAGSEGURO, 10000, 199),
      sale(DEBITO, MERCADO_PAGO, 5000, 100, { tabId: 2 }),
    ]);

    const debit = totals.methods.find((line) => line.paymentMethodId === DEBITO)!;
    expect(debit.name).toBe("Cartão de débito");
    expect(values(debit)).toEqual({ grossCents: 15000, feeCents: 299, netCents: 14701 });
    expect(debit.machines.map((line) => [line.name, line.grossCents])).toEqual([
      ["PagSeguro", 10000],
      ["Mercado Pago", 5000],
    ]);
  });

  it("FR-37: lists every active method, even at R$ 0,00, and inactive ones with sales, in display order", () => {
    const empty = totalsOf([]);
    expect(empty.methods.map((line) => line.name)).toEqual([
      "Dinheiro",
      "Cartão de débito",
      "Cartão de crédito",
      "PIX/Depósito",
    ]);
    expect(empty.methods.every((line) => line.grossCents === 0 && line.machines.length === 0)).toBe(
      true,
    );
    expect(values(empty.total)).toEqual({ grossCents: 0, feeCents: 0, netCents: 0 });

    const withCheque = totalsOf([sale(CHEQUE, null, 3000)]);
    const cheque = withCheque.methods.at(-1)!;
    expect(cheque).toMatchObject({ name: "Cheque", active: false, grossCents: 3000 });
  });

  it("RN-05: method totals include the day's refunds, gross, fee and net apart", () => {
    const totals = totalsOf([
      sale(CREDITO, MERCADO_PAGO, 15000, 569),
      // FR-04 / RN-04: a refund registered today is a negative row of today.
      sale(CREDITO, MERCADO_PAGO, -5000, -190, { type: "refund" }),
      sale(DINHEIRO, null, 2500),
      sale(DINHEIRO, null, -1000, 0, { type: "refund" }),
    ]);

    const credit = totals.methods.find((line) => line.paymentMethodId === CREDITO)!;
    expect(values(credit)).toEqual({ grossCents: 10000, feeCents: 379, netCents: 9621 });
    expect(values(credit.machines.find((line) => line.cardMachineId === MERCADO_PAGO)!)).toEqual(
      values(credit),
    );
    const cash = totals.methods.find((line) => line.paymentMethodId === DINHEIRO)!;
    expect(values(cash)).toEqual({ grossCents: 1500, feeCents: 0, netCents: 1500 });
    expect(values(totals.total)).toEqual({ grossCents: 11500, feeCents: 379, netCents: 11121 });
  });

  it('FR-37: PIX without a machine is a "Sem maquininha" sub-line', () => {
    const totals = totalsOf([sale(PIX, null, 800), sale(PIX, PAGSEGURO, 2000, 20)]);

    const pix = totals.methods.find((line) => line.paymentMethodId === PIX)!;
    expect(pix.machines.map((line) => [line.cardMachineId, line.name, line.grossCents])).toEqual([
      [PAGSEGURO, "PagSeguro", 2000],
      [MERCADO_PAGO, "Mercado Pago", 0],
      [null, NO_MACHINE_LABEL, 800],
    ]);
    expect(NO_MACHINE_LABEL).toBe("Sem maquininha");
  });

  it("FR-37: a method with sales lists every active machine (R$ 0,00 too) and inactive machines with sales", () => {
    const totals = totalsOf([sale(DEBITO, STONE, 4000, 40)]);

    const debit = totals.methods.find((line) => line.paymentMethodId === DEBITO)!;
    expect(debit.machines.map((line) => [line.name, line.active, line.grossCents])).toEqual([
      ["PagSeguro", true, 0],
      ["Mercado Pago", true, 0],
      ["Stone", false, 4000],
    ]);
    // A method without sales that day stays one line (CS-4: a short section).
    const credit = totals.methods.find((line) => line.paymentMethodId === CREDITO)!;
    expect(credit.machines).toEqual([]);
  });

  it("FR-37: methods that do not use a machine have no sub-lines", () => {
    const totals = totalsOf([sale(DINHEIRO, null, 2500)]);
    expect(totals.methods.find((line) => line.paymentMethodId === DINHEIRO)!.machines).toEqual([]);
  });

  it("FR-37: a sale with a machine on a method that no longer uses one still shows its machine", () => {
    // The method was changed to "not_applicable" after the sale (FR-15): the sale keeps it.
    const totals = totalsOf([sale(DINHEIRO, PAGSEGURO, 1200), sale(DINHEIRO, null, 300)]);
    const cash = totals.methods.find((line) => line.paymentMethodId === DINHEIRO)!;
    expect(cash.machines.map((line) => [line.name, line.grossCents])).toEqual([
      ["PagSeguro", 1200],
      ["Mercado Pago", 0],
      [NO_MACHINE_LABEL, 300],
    ]);
  });

  it("FR-37: machine sub-lines add up to their method, and the methods to the day total", () => {
    const sales = [
      sale(DEBITO, PAGSEGURO, 10000, 199),
      sale(DEBITO, MERCADO_PAGO, 5000, 100, { tabId: 2 }),
      sale(CREDITO, PAGSEGURO, 33333, 1263),
      sale(CREDITO, MERCADO_PAGO, -1111, -42, { type: "refund" }),
      sale(PIX, null, 800),
      sale(PIX, MERCADO_PAGO, 999, 10),
      sale(DINHEIRO, null, 2500, 0, { tabId: 2 }),
    ];
    const totals = totalsOf(sales);

    for (const line of totals.methods.filter((m) => m.machines.length > 0)) {
      const sum = line.machines.reduce(
        (acc, sub) => ({
          grossCents: acc.grossCents + sub.grossCents,
          feeCents: acc.feeCents + sub.feeCents,
          netCents: acc.netCents + sub.netCents,
        }),
        { grossCents: 0, feeCents: 0, netCents: 0 },
      );
      expect(sum, line.name).toEqual(values(line));
    }
    const methodSum = totals.methods.reduce((acc, line) => acc + line.grossCents, 0);
    expect(methodSum).toBe(totals.total.grossCents);
  });

  it("FR-37: method totals equal the day report's methodTotals (FR-19)", () => {
    const sales = [
      sale(DEBITO, PAGSEGURO, 10000, 199),
      sale(CREDITO, MERCADO_PAGO, 15000, 569, { tabId: 2 }),
      sale(CREDITO, MERCADO_PAGO, -5000, -190, { type: "refund" }),
      sale(PIX, null, 800),
      sale(CHEQUE, null, 3000),
    ];
    const matrix = buildDayMatrix({ tabs, methods, sales });
    const totals = buildDayPaymentTotals({ matrix, methods, machines, sales });

    expect(totals.methods.map((line) => line.paymentMethodId)).toEqual(
      matrix.methods.map((column) => column.paymentMethodId),
    );
    expect(totals.methods.map(values)).toEqual(matrix.methodTotals);
    expect(values(totals.total)).toEqual(matrix.total);
  });
});
