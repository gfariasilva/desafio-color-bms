import type { FastifyInstance } from "fastify";
import { dayParamsSchema, saveInvestmentRateInputSchema } from "@color-bms/core";
import type { Clock } from "../../clock";
import type { DatabaseConnection } from "../../db/client";
import { parseOr400, sendError } from "../../http/route-helpers";
import { getDayInvestmentReserve, saveInvestmentRate } from "./investment-reserve.repository";

/** FR-36: the investment rate of a day (Fechamento) and its reserve (RN-16). */
export function registerInvestmentReserveRoutes(
  app: FastifyInstance,
  { db }: DatabaseConnection,
  clock: Clock,
): void {
  app.get("/api/days/:date/investment-rate", async (request, reply) => {
    const params = parseOr400(dayParamsSchema, request.params, reply);
    if (!params) return reply;
    return getDayInvestmentReserve(db, params.date, clock());
  });

  // Body `{ ratePpm }`: the day's own rate, or null to follow the default again (FR-36).
  app.put("/api/days/:date/investment-rate", async (request, reply) => {
    const params = parseOr400(dayParamsSchema, request.params, reply);
    if (!params) return reply;
    const input = parseOr400(saveInvestmentRateInputSchema, request.body, reply);
    if (!input) return reply;
    try {
      return saveInvestmentRate(db, params.date, input, clock());
    } catch (error) {
      return sendError(reply, error);
    }
  });
}
