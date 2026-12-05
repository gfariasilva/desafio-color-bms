import { z } from "zod";
import { INVALID_BODY } from "../catalog/categories";
import { formatCents } from "../format/currency";
import { formatCivilDate, formatYearMonth } from "../format/date";
import { MAX_SALE_CENTS } from "../format/money-input";
import { civilDateSchema } from "../payments/card-fees";
import { monthOf } from "../sales/sale-rules";
import type { CivilDate } from "../time/civil-date";

/**
 * FR-35: the opening cash of a day ("saldo inicial do caixa"): a value **saved** during the
 * day, on Vendas and on Fechamento, and used by the closing (FR-08, RN-07). Until it is saved,
 * the screens show the last count as a suggestion (A-12), never saved without the owner.
 */

export const OPENING_CASH_TEXTS = {
  required: "Informe o saldo inicial do caixa.",
} as const;

/** An amount of cash in the till: integer cents, from R$ 0,00 to R$ 999.999,99. */
export function cashAmountSchema(requiredMessage: string) {
  return z
    .number({ message: requiredMessage })
    .int("Valor inválido.")
    .min(0, "O valor não pode ser negativo.")
    .max(MAX_SALE_CENTS, `O valor máximo é ${formatCents(MAX_SALE_CENTS)}.`);
}

/** Body of PUT /api/days/:date/opening-cash. */
export const saveOpeningCashInputSchema = z.object(
  { openingCashCents: cashAmountSchema(OPENING_CASH_TEXTS.required) },
  INVALID_BODY,
);
export type SaveOpeningCashInput = z.infer<typeof saveOpeningCashInputSchema>;

/**
 * Response of GET and PUT /api/days/:date/opening-cash, and the `openingCash` of the closing
 * screen (FR-08): the same object on both screens, so both show the same value.
 */
export const dayOpeningCashSchema = z.object({
  date: civilDateSchema("Data inválida."),
  /** The saved value; on a closed day, the one it was closed with. Null: nothing saved yet. */
  openingCashCents: z.number().int().nullable(),
  /** A-12: the counted cash of the latest closing before the date; null on the first day. */
  suggestedOpeningCashCents: z.number().int().nullable(),
  /** The date of that closing. */
  suggestedFrom: civilDateSchema("Data inválida.").nullable(),
  /** Why the value cannot be changed (pt-BR: closed day or month, future date), or null. */
  readOnly: z.string().nullable(),
});
export type DayOpeningCash = z.infer<typeof dayOpeningCashSchema>;

/** Why the opening cash of a date cannot be saved; the server maps `kind` to the HTTP status. */
export interface OpeningCashBlock {
  kind: "future" | "month_closed" | "day_closed";
  message: string;
}

/**
 * FR-35: can the opening cash of this date be saved now? In order:
 * - RN-15: not a future date;
 * - RN-14: not in a closed month (reported first, as it must be reopened first);
 * - RN-14: not on a closed day ("o saldo inicial do caixa de um dia fechado não pode ser
 *   alterado").
 */
export function openingCashBlock(
  date: CivilDate,
  today: CivilDate,
  status: { dayClosed: boolean; monthClosed: boolean },
): OpeningCashBlock | null {
  if (date > today) {
    return {
      kind: "future",
      message: "Não é possível salvar o saldo inicial do caixa de um dia futuro.",
    };
  }
  if (status.monthClosed) {
    return {
      kind: "month_closed",
      message: `O mês ${formatYearMonth(monthOf(date))} está fechado: o saldo inicial do caixa não pode ser alterado.`,
    };
  }
  if (status.dayClosed) {
    return {
      kind: "day_closed",
      message: `Dia ${formatCivilDate(date)} fechado: o saldo inicial do caixa não pode ser alterado.`,
    };
  }
  return null;
}

/** A-12: "sugerido do fechamento de dd/mm", under the suggested value. */
export function openingCashSuggestionLabel(from: CivilDate): string {
  return `sugerido do fechamento de ${formatCivilDate(from).slice(0, 5)}`;
}

/**
 * FR-35: the Fechamento hint when the saved value differs from the counted cash of the last
 * closing before the date (e.g. an earlier day was re-closed with another count). Only a hint:
 * the saved value is never changed by another closing. Null when there is nothing to say.
 */
export function openingCashMismatch(openingCash: DayOpeningCash): string | null {
  const { openingCashCents, suggestedOpeningCashCents, suggestedFrom, readOnly } = openingCash;
  if (readOnly !== null || openingCashCents === null) return null;
  if (suggestedOpeningCashCents === null || suggestedFrom === null) return null;
  if (openingCashCents === suggestedOpeningCashCents) return null;
  return `Diferente do dinheiro contado no fechamento de ${formatCivilDate(suggestedFrom)} (${formatCents(suggestedOpeningCashCents)}).`;
}
