import { describe, expect, it } from "vitest";
import { formatCents } from "../format/currency";
import {
  dayOpeningCashSchema,
  OPENING_CASH_TEXTS,
  openingCashBlock,
  openingCashMismatch,
  openingCashSuggestionLabel,
  saveOpeningCashInputSchema,
  type DayOpeningCash,
} from "./opening-cash";

const TODAY = "2026-12-05";
const OPEN = { dayClosed: false, monthClosed: false };

function openingCash(overrides: Partial<DayOpeningCash> = {}): DayOpeningCash {
  return {
    date: TODAY,
    openingCashCents: null,
    suggestedOpeningCashCents: 15000,
    suggestedFrom: "2026-12-04",
    readOnly: null,
    ...overrides,
  };
}

describe("FR-35: openingCashBlock", () => {
  it("FR-35: today and earlier open days can be saved", () => {
    expect(openingCashBlock(TODAY, TODAY, OPEN)).toBeNull();
    expect(openingCashBlock("2026-11-30", TODAY, OPEN)).toBeNull();
  });

  it("RN-15: a future date is refused", () => {
    expect(openingCashBlock("2026-12-06", TODAY, OPEN)).toEqual({
      kind: "future",
      message: "Não é possível salvar o saldo inicial do caixa de um dia futuro.",
    });
  });

  it("RN-14: a closed day is read-only", () => {
    expect(openingCashBlock(TODAY, TODAY, { dayClosed: true, monthClosed: false })).toEqual({
      kind: "day_closed",
      message: "Dia 05/12/2026 fechado: o saldo inicial do caixa não pode ser alterado.",
    });
  });

  it("RN-14: a day of a closed month is read-only (the month is reported first)", () => {
    expect(openingCashBlock("2026-11-30", TODAY, { dayClosed: true, monthClosed: true })).toEqual({
      kind: "month_closed",
      message: "O mês 11/2026 está fechado: o saldo inicial do caixa não pode ser alterado.",
    });
  });
});

describe("FR-35: openingCashMismatch (the Fechamento hint)", () => {
  it("FR-35: a saved value different from the last count gets a hint", () => {
    expect(openingCashMismatch(openingCash({ openingCashCents: 20000 }))).toBe(
      `Diferente do dinheiro contado no fechamento de 04/12/2026 (${formatCents(15000)}).`,
    );
  });

  it("FR-35: no hint when the saved value equals the last count", () => {
    expect(openingCashMismatch(openingCash({ openingCashCents: 15000 }))).toBeNull();
  });

  it("FR-35: no hint while nothing is saved (the suggestion is shown instead)", () => {
    expect(openingCashMismatch(openingCash())).toBeNull();
  });

  it("FR-08: no hint on the first day (no previous closing)", () => {
    expect(
      openingCashMismatch(
        openingCash({ openingCashCents: 0, suggestedOpeningCashCents: null, suggestedFrom: null }),
      ),
    ).toBeNull();
  });

  it("RN-14: no hint on a closed day (nothing can change)", () => {
    expect(
      openingCashMismatch(openingCash({ openingCashCents: 20000, readOnly: "Dia fechado." })),
    ).toBeNull();
  });
});

describe("FR-35: openingCashSuggestionLabel", () => {
  it("A-12: names the closing the suggestion comes from, as dd/mm", () => {
    expect(openingCashSuggestionLabel("2026-12-04")).toBe("sugerido do fechamento de 04/12");
  });
});

describe("FR-35: saveOpeningCashInputSchema", () => {
  it("FR-35: accepts zero and the largest amount", () => {
    expect(saveOpeningCashInputSchema.parse({ openingCashCents: 0 })).toEqual({
      openingCashCents: 0,
    });
    expect(saveOpeningCashInputSchema.parse({ openingCashCents: 99_999_999 })).toEqual({
      openingCashCents: 99_999_999,
    });
  });

  it("FR-35: refuses a negative value", () => {
    const result = saveOpeningCashInputSchema.safeParse({ openingCashCents: -1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("O valor não pode ser negativo.");
  });

  it("FR-35: refuses fractions of a cent, a missing value and values above the maximum", () => {
    expect(saveOpeningCashInputSchema.safeParse({ openingCashCents: 1.5 }).success).toBe(false);
    expect(saveOpeningCashInputSchema.safeParse({ openingCashCents: 100_000_000 }).success).toBe(
      false,
    );
    const missing = saveOpeningCashInputSchema.safeParse({});
    expect(missing.error?.issues[0]?.message).toBe(OPENING_CASH_TEXTS.required);
  });

  it("FR-35: the response schema accepts an unsaved day", () => {
    expect(dayOpeningCashSchema.parse(openingCash())).toEqual(openingCash());
  });
});
