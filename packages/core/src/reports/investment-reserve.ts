import { z } from "zod";
import { INVALID_BODY } from "../catalog/categories";
import { formatCivilDate, formatYearMonth } from "../format/date";
import { civilDateSchema } from "../payments/card-fees";
import { parseRatePercent, RATE_PPM_MAX } from "../payments/rate";
import { roundHalfUpDiv } from "../sales/sale-amounts";
import { monthOf } from "../sales/sale-rules";
import type { CivilDate } from "../time/civil-date";

/**
 * FR-36 / RN-16: the investment reserve ("reserva para investimentos"). Each day sets aside a
 * share of its net income: reserve = round(max(net of the day; 0) × rate of the day), half-up,
 * **per day**. The reserve of a period is the Σ of its days. It is only a calculation: it is
 * never stored (spec §6.3), it is not an expense and it does not touch the cash (RN-07). It
 * reduces the Saldo mensal (RN-10).
 *
 * Rates are integers, percent × 10,000 (ppm), like the card-fee rates (FR-15): 3% → 30000.
 * The rate of a day is the one stored in the day (its own, or the one stamped at the closing,
 * FR-08); an open day without one follows the **current** default (FR-33).
 */

/** RN-12 (version 1.1): the default investment rate, 3%, while no setting is stored. */
export const DEFAULT_INVESTMENT_RATE_PPM = 30_000;

const PPM_DIVISOR = 1_000_000;

/**
 * RN-16: the reserve of one day, in integer cents. A day with negative net (refunds larger
 * than the sales) has R$ 0,00.
 *
 * @example dayInvestmentReserveCents(123455, 30000) // 3704 (R$ 1.234,55 × 3% = 37,0365)
 */
export function dayInvestmentReserveCents(netCents: number, ratePpm: number): number {
  if (!Number.isSafeInteger(netCents)) {
    throw new RangeError(`dayInvestmentReserveCents expects integer cents, received ${netCents}`);
  }
  if (!Number.isSafeInteger(ratePpm) || ratePpm < 0 || ratePpm > RATE_PPM_MAX) {
    throw new RangeError(`dayInvestmentReserveCents expects a rate in ppm, received ${ratePpm}`);
  }
  if (netCents <= 0) return 0;
  return roundHalfUpDiv(netCents * ratePpm, PPM_DIVISOR);
}

/** One day's net, as read from the sales (several rows of the same day are added). */
export interface DayNet {
  date: CivilDate;
  netCents: number;
}

/** A rate stored in a day (`days.investment_rate_ppm`). */
export interface StoredInvestmentRate {
  date: CivilDate;
  ratePpm: number;
}

/** What the reports need to know about the rates: the stored ones and the current default. */
export interface InvestmentRates {
  defaultRatePpm: number;
  stored: readonly StoredInvestmentRate[];
}

/** RN-16: the rate of a day: the stored one, else the current default. */
export function investmentRateOf(date: CivilDate, rates: InvestmentRates): number {
  return rates.stored.find((rate) => rate.date === date)?.ratePpm ?? rates.defaultRatePpm;
}

export interface DayInvestmentReserve {
  date: CivilDate;
  netCents: number;
  ratePpm: number;
  reserveCents: number;
}

/**
 * RN-16: the reserve of a period: each day's net (rows of the same day added first), its rate
 * and its reserve, in date order, and the Σ of the day reserves. Not rate × the period's net:
 * a negative day counts as zero, so the period reserve can be a little larger.
 */
export function investmentReserveOfDays(input: {
  dayNets: readonly DayNet[];
  storedRates: readonly StoredInvestmentRate[];
  defaultRatePpm: number;
}): { days: DayInvestmentReserve[]; totalCents: number } {
  const netByDate = new Map<CivilDate, number>();
  for (const { date, netCents } of input.dayNets) {
    netByDate.set(date, (netByDate.get(date) ?? 0) + netCents);
  }
  const rates: InvestmentRates = {
    defaultRatePpm: input.defaultRatePpm,
    stored: input.storedRates,
  };
  const days = [...netByDate.entries()]
    // Civil dates compare correctly as text.
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, netCents]) => {
      const ratePpm = investmentRateOf(date, rates);
      return {
        date,
        netCents,
        ratePpm,
        reserveCents: dayInvestmentReserveCents(netCents, ratePpm),
      };
    });
  return { days, totalCents: days.reduce((sum, day) => sum + day.reserveCents, 0) };
}

/**
 * FR-36: a rate for display, without trailing zeros: 30000 → "3%", 35000 → "3,5%",
 * 37900 → "3,79%".
 */
export function formatInvestmentRate(ratePpm: number): string {
  if (!Number.isSafeInteger(ratePpm) || ratePpm < 0) {
    throw new RangeError(
      `formatInvestmentRate expects a non-negative integer, received ${ratePpm}`,
    );
  }
  const integerPart = Math.trunc(ratePpm / 10_000);
  const decimals = String(ratePpm % 10_000)
    .padStart(4, "0")
    .replace(/0+$/, "");
  return decimals === "" ? `${integerPart}%` : `${integerPart},${decimals}%`;
}

/** FR-36: "Reserva para investimentos (3%)", the line of the day report. */
export function investmentReserveLabel(ratePpm: number): string {
  return `Reserva para investimentos (${formatInvestmentRate(ratePpm)})`;
}

/** FR-36: what the owner typed ("5", "3,5", "3,5%") → ppm; null when it is not 0%–100%. */
export function parseInvestmentRateInput(text: string): number | null {
  return parseRatePercent(text);
}

const RATE_MESSAGE = "Taxa de investimento inválida: use de 0% a 100%.";

/** A stored investment rate: an integer from 0 (0%) to RATE_PPM_MAX (100%). */
export function investmentRatePpmSchema(message = RATE_MESSAGE) {
  return z.number({ message }).int(message).min(0, message).max(RATE_PPM_MAX, message);
}

/** Body of PUT /api/days/:date/investment-rate: a rate, or null to use the default again. */
export const saveInvestmentRateInputSchema = z.object(
  { ratePpm: investmentRatePpmSchema().nullable() },
  INVALID_BODY,
);
export type SaveInvestmentRateInput = z.infer<typeof saveInvestmentRateInputSchema>;

/**
 * Response of GET and PUT /api/days/:date/investment-rate, and the `investmentReserve` of the
 * closing screen (FR-08) and the day report (FR-19).
 */
export const dayInvestmentReserveSchema = z.object({
  date: civilDateSchema("Data inválida."),
  /** RN-16: the day's net (Σ net of sales and refunds, RN-05). */
  netCents: z.number().int(),
  /** The rate in effect: `ownRatePpm`, else `defaultRatePpm`. */
  ratePpm: z.number().int(),
  /** The rate stored in the day (its own, or stamped at the closing); null: follows the default. */
  ownRatePpm: z.number().int().nullable(),
  /** FR-33: the current default rate. */
  defaultRatePpm: z.number().int(),
  /** RN-16: the day's reserve. */
  reserveCents: z.number().int(),
  /** Why the rate cannot be changed (pt-BR: closed day or month, future date), or null. */
  readOnly: z.string().nullable(),
});
export type DayInvestmentReserveResponse = z.infer<typeof dayInvestmentReserveSchema>;

/** Why the rate of a date cannot be changed; the server maps `kind` to the HTTP status. */
export interface InvestmentRateBlock {
  kind: "future" | "month_closed" | "day_closed";
  message: string;
}

/**
 * FR-36: can the investment rate of this date be changed now? In order:
 * - RN-15: not a future date;
 * - RN-14: not in a closed month;
 * - RN-14: not on a closed day ("é preciso reabrir o dia", FR-09).
 */
export function investmentRateBlock(
  date: CivilDate,
  today: CivilDate,
  status: { dayClosed: boolean; monthClosed: boolean },
): InvestmentRateBlock | null {
  if (date > today) {
    return {
      kind: "future",
      message: "Não é possível mudar a taxa de investimento de um dia futuro.",
    };
  }
  if (status.monthClosed) {
    return {
      kind: "month_closed",
      message: `O mês ${formatYearMonth(monthOf(date))} está fechado: a taxa de investimento não pode ser alterada.`,
    };
  }
  if (status.dayClosed) {
    return {
      kind: "day_closed",
      message: `Dia ${formatCivilDate(date)} fechado: para mudar a taxa de investimento, é preciso reabrir o dia.`,
    };
  }
  return null;
}
