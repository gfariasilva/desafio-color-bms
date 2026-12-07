import { and, between, eq, isNotNull, sql } from "drizzle-orm";
import {
  dayInvestmentReserveCents,
  DAY_CLOSED_CODE,
  investmentRateBlock,
  todayCivilDate,
  type CivilDate,
  type DayInvestmentReserveResponse,
  type DayNet,
  type InvestmentRates,
  type SaveInvestmentRateInput,
} from "@color-bms/core";
import type { AppDatabase, AppTransaction } from "../../db/client";
import { days, sales } from "../../db/schema";
import { BusinessError } from "../../http/route-helpers";
import { recordAudit } from "../audit/audit.repository";
import { periodStatus } from "../periods/period-status";
import { readDefaultInvestmentRatePpm } from "../settings/settings.repository";

/**
 * FR-36 / RN-16: the investment reserve. Only the **rate** is stored, in `days`
 * (`investment_rate_ppm`): when the owner changes a day's rate, and at every closing (FR-08).
 * The reserve itself is always computed from the day's net (spec §6.3).
 */

type Db = AppDatabase | AppTransaction;

/** The rate stored in the day's row, or null (no row, or an open day following the default). */
export function storedInvestmentRate(db: Db, date: CivilDate): number | null {
  const row = db
    .select({ ratePpm: days.investmentRatePpm })
    .from(days)
    .where(eq(days.date, date))
    .get();
  return row?.ratePpm ?? null;
}

/** RN-16: the rate in effect on a date: the stored one, else the current default (FR-33). */
export function effectiveInvestmentRate(db: Db, date: CivilDate): number {
  return storedInvestmentRate(db, date) ?? readDefaultInvestmentRatePpm(db);
}

/** RN-16 / RN-05: the day's net, Σ net of its sales and refunds. */
function dayNetCents(db: Db, date: CivilDate): number {
  const row = db
    .select({ net: sql<number>`coalesce(sum(${sales.netCents}), 0)`.mapWith(Number) })
    .from(sales)
    .where(eq(sales.date, date))
    .get();
  return row?.net ?? 0;
}

/** FR-36: the day's rate and reserve, as Fechamento, the day report and the PUT show them. */
export function getDayInvestmentReserve(
  db: Db,
  date: CivilDate,
  now: Date,
): DayInvestmentReserveResponse {
  const ownRatePpm = storedInvestmentRate(db, date);
  const defaultRatePpm = readDefaultInvestmentRatePpm(db);
  const ratePpm = ownRatePpm ?? defaultRatePpm;
  const netCents = dayNetCents(db, date);
  return {
    date,
    netCents,
    ratePpm,
    ownRatePpm,
    defaultRatePpm,
    reserveCents: dayInvestmentReserveCents(netCents, ratePpm),
    readOnly:
      investmentRateBlock(date, todayCivilDate(now), periodStatus(db, date))?.message ?? null,
  };
}

/**
 * FR-36: sets the rate of an open day (RN-15: not in the future; RN-14: not on a closed day or
 * month), or clears it (null: back to the default). Creates the day's row with status open
 * when there is none: such a row is not movement (A-15). The change and its audit row (FR-18)
 * go in one transaction; a save that changes nothing writes nothing.
 */
export function saveInvestmentRate(
  db: AppDatabase,
  date: CivilDate,
  input: SaveInvestmentRateInput,
  now: Date,
): DayInvestmentReserveResponse {
  return db.transaction((tx) => {
    const block = investmentRateBlock(date, todayCivilDate(now), periodStatus(tx, date));
    if (block) {
      throw new BusinessError(
        block.kind === "future" ? 400 : 409,
        block.message,
        block.kind === "future" ? undefined : DAY_CLOSED_CODE,
      );
    }
    const before = storedInvestmentRate(tx, date);
    if (before !== input.ratePpm) {
      tx.insert(days)
        .values({ date, status: "open", investmentRatePpm: input.ratePpm })
        .onConflictDoUpdate({ target: days.date, set: { investmentRatePpm: input.ratePpm } })
        .run();
      recordAudit(
        tx,
        {
          entity: "day",
          entityId: date,
          action: "update",
          before: { investmentRatePpm: before },
          after: { investmentRatePpm: input.ratePpm },
        },
        now,
      );
    }
    return getDayInvestmentReserve(tx, date, now);
  });
}

/**
 * RN-16: the rates the reports need for the civil dates `from`…`to`: the ones stored in days,
 * and the current default for the days without one.
 */
export function investmentRatesBetween(db: Db, from: CivilDate, to: CivilDate): InvestmentRates {
  const stored = db
    .select({ date: days.date, ratePpm: days.investmentRatePpm })
    .from(days)
    // Civil dates compare correctly as text.
    .where(and(between(days.date, from, to), isNotNull(days.investmentRatePpm)))
    .all()
    .flatMap((row) => (row.ratePpm === null ? [] : [{ date: row.date, ratePpm: row.ratePpm }]));
  return { defaultRatePpm: readDefaultInvestmentRatePpm(db), stored };
}

/** RN-16: Σ net of the sales and refunds of each date in `from`…`to` (the reserve's input). */
export function dayNetsBetween(db: Db, from: CivilDate, to: CivilDate): DayNet[] {
  return db
    .select({
      date: sales.date,
      netCents: sql<number>`sum(${sales.netCents})`.mapWith(Number),
    })
    .from(sales)
    .where(between(sales.date, from, to))
    .groupBy(sales.date)
    .all();
}
