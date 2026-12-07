import { describe, expect, it } from "vitest";
import {
  dayInvestmentReserveCents,
  DEFAULT_INVESTMENT_RATE_PPM,
  formatInvestmentRate,
  investmentRateBlock,
  investmentReserveLabel,
  investmentReserveOfDays,
  parseInvestmentRateInput,
  saveInvestmentRateInputSchema,
} from "./investment-reserve";

const TODAY = "2026-11-18";
const OPEN = { dayClosed: false, monthClosed: false };

describe("RN-16: dayInvestmentReserveCents", () => {
  it("RN-16: the spec example, R$ 1.234,55 at 3% → R$ 37,04 (37,0365 rounded)", () => {
    expect(dayInvestmentReserveCents(123455, 30000)).toBe(3704);
  });

  it("RN-16: FR-36 examples: R$ 1.000,00 at 3% → R$ 30,00; at 5% → R$ 50,00", () => {
    expect(dayInvestmentReserveCents(100000, 30000)).toBe(3000);
    expect(dayInvestmentReserveCents(100000, 50000)).toBe(5000);
  });

  it("RN-16: rounds half-up at 0,005 (R$ 0,50 at 1% = 0,005 → R$ 0,01)", () => {
    expect(dayInvestmentReserveCents(50, 10000)).toBe(1);
    // 0,0049 → R$ 0,00.
    expect(dayInvestmentReserveCents(49, 10000)).toBe(0);
  });

  it("RN-16: a day with negative net has a reserve of R$ 0,00", () => {
    expect(dayInvestmentReserveCents(-5000, 30000)).toBe(0);
  });

  it("RN-16: net zero, or rate 0%, gives R$ 0,00; rate 100% gives the whole net", () => {
    expect(dayInvestmentReserveCents(0, 30000)).toBe(0);
    expect(dayInvestmentReserveCents(100000, 0)).toBe(0);
    expect(dayInvestmentReserveCents(100000, 1_000_000)).toBe(100000);
  });

  it("RN-16: a very large day stays exact (R$ 99.999.999,99 at 3,7999%)", () => {
    // 9,999,999,999 × 37,999 = 379,989,999,962,001 (a safe integer) ÷ 1,000,000 → 379,989,999.96…
    expect(dayInvestmentReserveCents(9_999_999_999, 37_999)).toBe(379_990_000);
  });

  it("RN-16: refuses non-integer cents or an invalid rate", () => {
    expect(() => dayInvestmentReserveCents(10.5, 30000)).toThrow(RangeError);
    expect(() => dayInvestmentReserveCents(1000, -1)).toThrow(RangeError);
    expect(() => dayInvestmentReserveCents(1000, 1_000_001)).toThrow(RangeError);
  });
});

describe("RN-16: investmentReserveOfDays", () => {
  it("RN-16: the period reserve is Σ day reserves, not rate × the period net", () => {
    // Day 1: +R$ 1.000,00; day 2: −R$ 400,00 (refunds). Month net R$ 600,00 × 3% = R$ 18,00,
    // but the reserve is R$ 30,00 + R$ 0,00 = R$ 30,00.
    const result = investmentReserveOfDays({
      dayNets: [
        { date: "2026-11-02", netCents: 100000 },
        { date: "2026-11-03", netCents: -40000 },
      ],
      storedRates: [],
      defaultRatePpm: DEFAULT_INVESTMENT_RATE_PPM,
    });
    expect(result.totalCents).toBe(3000);
    expect(result.days).toEqual([
      { date: "2026-11-02", netCents: 100000, ratePpm: 30000, reserveCents: 3000 },
      { date: "2026-11-03", netCents: -40000, ratePpm: 30000, reserveCents: 0 },
    ]);
  });

  it("RN-16: a day's stored rate wins; a day without one follows the current default", () => {
    // A closed day stamped at 3% ignores a new default of 4%; an open day follows it.
    const result = investmentReserveOfDays({
      dayNets: [
        { date: "2026-11-02", netCents: 100000 },
        { date: "2026-11-03", netCents: 100000 },
      ],
      storedRates: [{ date: "2026-11-02", ratePpm: 30000 }],
      defaultRatePpm: 40000,
    });
    expect(result.days.map((day) => day.ratePpm)).toEqual([30000, 40000]);
    expect(result.totalCents).toBe(3000 + 4000);
  });

  it("RN-16: net rows of the same day are added before rounding (rounded per day)", () => {
    // Two rows of R$ 0,25 at 1%: per row 0,0025 → 0 each, but the day (R$ 0,50) → R$ 0,01.
    const result = investmentReserveOfDays({
      dayNets: [
        { date: "2026-11-02", netCents: 25 },
        { date: "2026-11-02", netCents: 25 },
      ],
      storedRates: [],
      defaultRatePpm: 10000,
    });
    expect(result.days).toEqual([
      { date: "2026-11-02", netCents: 50, ratePpm: 10000, reserveCents: 1 },
    ]);
    expect(result.totalCents).toBe(1);
  });

  it("RN-16: no days → R$ 0,00; days are listed in date order", () => {
    expect(
      investmentReserveOfDays({ dayNets: [], storedRates: [], defaultRatePpm: 30000 }),
    ).toEqual({ days: [], totalCents: 0 });
    const result = investmentReserveOfDays({
      dayNets: [
        { date: "2026-11-05", netCents: 100 },
        { date: "2026-11-01", netCents: 100 },
      ],
      storedRates: [],
      defaultRatePpm: 30000,
    });
    expect(result.days.map((day) => day.date)).toEqual(["2026-11-01", "2026-11-05"]);
  });
});

describe("FR-36: investmentRateBlock", () => {
  it("FR-36: an open day of an open month can have its rate changed", () => {
    expect(investmentRateBlock(TODAY, TODAY, OPEN)).toBeNull();
  });

  it("RN-14: a closed day is blocked and says it must be reopened (FR-09)", () => {
    expect(
      investmentRateBlock("2026-11-17", TODAY, { dayClosed: true, monthClosed: false }),
    ).toEqual({
      kind: "day_closed",
      message:
        "Dia 17/11/2026 fechado: para mudar a taxa de investimento, é preciso reabrir o dia.",
    });
  });

  it("RN-14: a closed month is reported first", () => {
    expect(
      investmentRateBlock("2026-10-10", TODAY, { dayClosed: true, monthClosed: true })?.kind,
    ).toBe("month_closed");
  });

  it("RN-15: a future day is blocked", () => {
    expect(investmentRateBlock("2026-11-19", TODAY, OPEN)?.kind).toBe("future");
  });
});

describe("FR-36: rate input and labels", () => {
  it("FR-36: the rate is shown without trailing zeros", () => {
    expect(formatInvestmentRate(30000)).toBe("3%");
    expect(formatInvestmentRate(35000)).toBe("3,5%");
    expect(formatInvestmentRate(37900)).toBe("3,79%");
    expect(formatInvestmentRate(0)).toBe("0%");
    expect(formatInvestmentRate(1_000_000)).toBe("100%");
  });

  it("FR-36: 'Reserva para investimentos (3%)'", () => {
    expect(investmentReserveLabel(30000)).toBe("Reserva para investimentos (3%)");
  });

  it("FR-36: parses what the owner types into ppm, or null", () => {
    expect(parseInvestmentRateInput("5")).toBe(50000);
    expect(parseInvestmentRateInput("3,5%")).toBe(35000);
    expect(parseInvestmentRateInput("abc")).toBeNull();
    expect(parseInvestmentRateInput("101")).toBeNull();
  });

  it("FR-36: the PUT body takes a rate from 0% to 100%, or null (back to the default)", () => {
    expect(saveInvestmentRateInputSchema.parse({ ratePpm: 50000 })).toEqual({ ratePpm: 50000 });
    expect(saveInvestmentRateInputSchema.parse({ ratePpm: null })).toEqual({ ratePpm: null });
    expect(saveInvestmentRateInputSchema.safeParse({ ratePpm: 1_000_001 }).success).toBe(false);
    expect(saveInvestmentRateInputSchema.safeParse({ ratePpm: 1.5 }).success).toBe(false);
    expect(saveInvestmentRateInputSchema.safeParse({}).success).toBe(false);
  });
});
