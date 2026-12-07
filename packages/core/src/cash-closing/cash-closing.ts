import { z } from "zod";
import { INVALID_BODY } from "../catalog/categories";
import { civilDateSchema } from "../payments/card-fees";
import { dayInvestmentReserveSchema, investmentRatePpmSchema } from "../reports/investment-reserve";
import { dayPaymentTotalsSchema } from "./day-payment-totals";
import { cashAmountSchema, dayOpeningCashSchema, OPENING_CASH_TEXTS } from "./opening-cash";

/**
 * FR-08: the cash closing ("fechamento de caixa") of a day: the owner counts the cash in the
 * till, the system compares it with the expected cash (RN-07) and the day is locked (RN-14).
 * Expected cash and difference are **stored** at closing time as history (spec §6.3).
 */

export const CASH_CLOSING_NOTE_MAX = 200;

/** HTTP 409 code: the day has no movement, so it does not need closing (A-15). */
export const NO_MOVEMENT_CODE = "no_movement";

/**
 * HTTP 409 code: the day's records changed after the screen computed the expected cash, so the
 * difference the owner saw (and confirmed) is not the one that would be stored (FR-08).
 */
export const CASH_CHANGED_CODE = "cash_changed";

export const DAY_STATUSES = ["open", "closed"] as const;
export type DayStatus = (typeof DAY_STATUSES)[number];

export const DAY_STATUS_LABELS: Record<DayStatus, string> = { open: "Aberto", closed: "Fechado" };

/**
 * Body of POST /api/days/:date/close. The client sends only what the owner typed; the server
 * computes the expected cash and the difference itself (RN-07).
 */
export const closeDayInputSchema = z.object(
  {
    /**
     * Saldo inicial do caixa (FR-35): the day's saved value, or the suggestion (A-12) the owner
     * confirms by closing. When a value is saved, it must be this one (409 CASH_CHANGED_CODE).
     */
    openingCashCents: cashAmountSchema(OPENING_CASH_TEXTS.required),
    /** Dinheiro contado. */
    countedCashCents: cashAmountSchema("Informe o dinheiro contado."),
    /**
     * The expected cash the screen showed (RN-07). Optional; when sent, the server refuses the
     * closing (409 CASH_CHANGED_CODE) if its own recomputation differs, so a difference is
     * never stored without the owner having seen it (FR-08).
     */
    expectedCashCents: z.number({ message: "Valor inválido." }).int("Valor inválido.").optional(),
    /**
     * FR-36: the investment rate the screen showed. Optional; when sent, the server refuses the
     * closing (409 CASH_CHANGED_CODE) if the rate it would stamp differs, so the day is never
     * closed with a rate the owner did not see.
     */
    investmentRatePpm: investmentRatePpmSchema().optional(),
    /** Optional, e.g. to explain a difference (FR-08). */
    note: z
      .string({ message: "Observação inválida." })
      // Trimmed first, so spaces around the text never count toward the limit.
      .trim()
      .max(CASH_CLOSING_NOTE_MAX, `A observação pode ter até ${CASH_CLOSING_NOTE_MAX} caracteres.`)
      .nullable()
      .optional()
      // An empty note is no note.
      .transform((text) => (text ? text : text === undefined ? undefined : null)),
  },
  INVALID_BODY,
);
export type CloseDayInput = z.input<typeof closeDayInputSchema>;
export type ParsedCloseDayInput = z.output<typeof closeDayInputSchema>;

/** Params of the routes under /api/days/:date. */
export const dayParamsSchema = z.object({ date: civilDateSchema("Data inválida.") });

/** The closing stored on a closed day (spec §6.1 "Dia"). */
export const cashClosingSchema = z.object({
  openingCashCents: z.number().int(),
  expectedCashCents: z.number().int(),
  countedCashCents: z.number().int(),
  /** RN-07: counted − expected (> 0 sobra, < 0 falta). */
  differenceCents: z.number().int(),
  note: z.string().nullable(),
  /** ISO-8601 UTC instant. */
  closedAt: z.string(),
});
export type CashClosing = z.infer<typeof cashClosingSchema>;

/**
 * Response of GET /api/days/:date/cash-closing, POST /api/days/:date/close and
 * POST /api/days/:date/reopen: what the closing screen shows (FR-08, FR-09).
 */
export const dayCashClosingResponseSchema = z.object({
  date: civilDateSchema("Data inválida."),
  status: z.enum(DAY_STATUSES),
  /** A-15: any sale, refund, paid expense or sangria on the date. */
  hasMovement: z.boolean(),
  /** Why the day cannot be closed now (pt-BR), or null. */
  blocked: z.string().nullable(),
  /**
   * FR-09: why a closed day cannot be reopened now (pt-BR, e.g. its month is closed), or null.
   * Always null on an open day.
   */
  reopenBlocked: z.string().nullable(),
  /**
   * FR-35: the saved opening cash ("saldo inicial do caixa") and the A-12 suggestion, the same
   * object as GET /api/days/:date/opening-cash. A reopened day keeps its value as saved.
   */
  openingCash: dayOpeningCashSchema,
  /** RN-07 terms, computed from the day's records. */
  cashSalesCents: z.number().int(),
  tillExpensesCents: z.number().int(),
  withdrawalsCents: z.number().int(),
  /**
   * FR-37: the day's totals per payment method and card machine, computed from the day's
   * sales (never stored, spec §6.3), on open and closed days alike.
   */
  paymentTotals: dayPaymentTotalsSchema,
  /**
   * FR-36: the day's investment rate (editable on an open day) and reserve (RN-16), the same
   * object as GET /api/days/:date/investment-rate.
   */
  investmentReserve: dayInvestmentReserveSchema,
  /** The stored closing when the day is closed. */
  closing: cashClosingSchema.nullable(),
});
export type DayCashClosingResponse = z.infer<typeof dayCashClosingResponseSchema>;
