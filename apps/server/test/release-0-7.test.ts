import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultMigrationsFolder } from "../src/db/migrate";
import { writeFileAtomic } from "../src/modules/export/atomic-write";
import {
  createExportQueue,
  type ExportQueueOptions,
  type ExportQueueService,
} from "../src/modules/export/export-queue.service";
import { closeDayWithCount } from "./cash-closing-fixture";
import { createSale, NOW, useSalesApp } from "./sales-fixture";

/**
 * #34 (spec §9.6, release 0.7.0): the last migration of the release queues the monthly
 * spreadsheet of every month worked so far, so each `Mensal AAAA-MM.xlsx` is rewritten once
 * with the 0.7 layout (investment reserve, new saldo, subcategories, supplier categories).
 * The clock is 18/11/2026 15:00 (sales-fixture).
 */

const MIGRATION = "0023_queue_monthly_spreadsheets_0_7";
const silentLog = { info: () => {}, error: () => {} };

let tempDir: string;
let oneDrive: string;
let queue: ExportQueueService;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "color-bms-release-0-7-"));
  oneDrive = path.join(tempDir, "OneDrive", "Color");
  fs.mkdirSync(oneDrive, { recursive: true });
});

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

function makeQueue(
  connection: Parameters<typeof createExportQueue>[0]["connection"],
  overrides: Partial<ExportQueueOptions> = {},
): ExportQueueService {
  return createExportQueue({
    connection,
    folder: () => oneDrive,
    enabled: true,
    now: () => NOW,
    log: silentLog,
    writeFile: writeFileAtomic,
    schedule: () => () => {},
    ...overrides,
  });
}

const ctx = useSalesApp({
  exports: (connection) => {
    queue = makeQueue(connection);
    return queue;
  },
});

const OCTOBER_FILE = () => path.join(oneDrive, "2026", "10 - Outubro", "Mensal 2026-10.xlsx");

function runReleaseMigration(): void {
  const sql = fs.readFileSync(path.join(defaultMigrationsFolder(), `${MIGRATION}.sql`), "utf8");
  ctx.connection.sqlite.exec(sql);
}

function queueRows() {
  return ctx.connection.sqlite
    .prepare("select kind, reference, status, attempts from export_queue order by id")
    .all();
}

/** Days and months as a 0.6.0 database could have them, without going through the API. */
function insertClosedHistory(): void {
  const sqlite = ctx.connection.sqlite;
  const closedAt = NOW.toISOString();
  sqlite
    .prepare(
      `insert into days (date, status, closed_at) values
        ('2026-11-03', 'closed', ?), ('2026-11-04', 'closed', ?),
        ('2026-10-30', 'closed', ?), ('2026-12-01', 'open', null)`,
    )
    .run(closedAt, closedAt, closedAt);
  sqlite
    .prepare(
      "insert into months (year_month, status, closed_at) values ('2026-09', 'closed', ?) on conflict do nothing",
    )
    .run(closedAt);
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
  await queue.idle();
}

async function valueIn(file: string, sheetName: string, label: string): Promise<ExcelJS.CellValue> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) throw new Error(`No sheet "${sheetName}"`);
  let found: ExcelJS.CellValue = undefined;
  sheet.eachRow((row) => {
    if (found === undefined && row.getCell(1).value === label) found = row.getCell(2).value;
  });
  return found;
}

describe("#34: the 0.7.0 migration rewrites every monthly spreadsheet", () => {
  it("#34: the queue migration is the last migration of 0.7.0", () => {
    const journal = JSON.parse(
      fs.readFileSync(path.join(defaultMigrationsFolder(), "meta", "_journal.json"), "utf8"),
    ) as { entries: { tag: string }[] };
    expect(journal.entries.at(-1)?.tag).toBe(MIGRATION);
  });

  it("#34: the 0.7 migration queues one monthly_spreadsheet per month with a closed day or closed month, oldest first, and no daily items", () => {
    insertClosedHistory();
    runReleaseMigration();
    expect(queueRows()).toEqual([
      { kind: "monthly_spreadsheet", reference: "2026-09", status: "pending", attempts: 0 },
      { kind: "monthly_spreadsheet", reference: "2026-10", status: "pending", attempts: 0 },
      { kind: "monthly_spreadsheet", reference: "2026-11", status: "pending", attempts: 0 },
    ]);
  });

  it("#34: a monthly item already open in the queue is reused, not duplicated", () => {
    insertClosedHistory();
    // A 0.6.0 item that failed (e.g. the file was open in Excel) and one done long ago.
    ctx.connection.sqlite
      .prepare(
        `insert into export_queue (kind, reference, status, attempts, created_at) values
          ('monthly_spreadsheet', '2026-10', 'failed', 2, ?),
          ('monthly_spreadsheet', '2026-11', 'done', 1, ?)`,
      )
      .run(NOW.toISOString(), NOW.toISOString());
    runReleaseMigration();
    expect(queueRows()).toEqual([
      { kind: "monthly_spreadsheet", reference: "2026-10", status: "failed", attempts: 2 },
      { kind: "monthly_spreadsheet", reference: "2026-11", status: "done", attempts: 1 },
      { kind: "monthly_spreadsheet", reference: "2026-09", status: "pending", attempts: 0 },
      { kind: "monthly_spreadsheet", reference: "2026-11", status: "pending", attempts: 0 },
    ]);
  });

  it('#34: a closed month rewritten after the upgrade keeps "Versão final" and shows the reserve and the new saldo', async () => {
    // October worked and closed on 18/11/2026 15:00.
    await createSale(ctx, { date: "2026-10-10", grossCents: 2500 });
    await closeDayWithCount(ctx, "2026-10-10", { openingCashCents: 0, countedCashCents: 2500 });
    const close = await ctx.app.inject({ method: "POST", url: "/api/months/2026-10/close" });
    expect(close.statusCode, close.body).toBe(200);
    await vi.waitFor(() => expect(ctx.monthClosedCalls).toEqual(["2026-10"]));
    await settled();
    // The file as 0.6.0 left it (any older layout).
    fs.writeFileSync(OCTOBER_FILE(), "planilha antiga");
    const before = queueRows().length;

    runReleaseMigration();
    expect(queueRows().slice(before)).toEqual([
      { kind: "monthly_spreadsheet", reference: "2026-10", status: "pending", attempts: 0 },
    ]);
    // The first start after the update, a few days later.
    const later = makeQueue(ctx.connection, { now: () => new Date("2026-12-07T13:00:00.000Z") });
    await later.processAll();

    const file = OCTOBER_FILE();
    // A-25: still the final version, with the month's own closing date.
    expect(await valueIn(file, "Resumo", "Situação")).toBe(
      "Versão final: mês fechado em 18/11/2026 15:00",
    );
    // RN-16: 3% of R$ 25,00 = R$ 0,75; RN-10: saldo = R$ 25,00 − R$ 0,75.
    expect(await valueIn(file, "Resumo", "(−) Reserva para investimentos")).toBe(0.75);
    expect(await valueIn(file, "Resumo", "Saldo mensal")).toBe(24.25);
    expect(queueRows().at(-1)).toMatchObject({ reference: "2026-10", status: "done" });
  });
});
