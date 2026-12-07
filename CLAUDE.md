# CLAUDE.md

Financial management system for **Color**, a small stationery and copy shop in São Paulo. It is a **local web app**: a Node server on one Windows 11 PC, with the UI in the browser. It replaces the owner's hand-made Excel spreadsheets for sales, expenses, cash closing and reports, and exports `.xlsx` files and database backups to OneDrive.

- Requirements: [`docs/spec.md`](docs/spec.md) (pt-BR). Glossary of domain terms: **§3**.
- Work items: [`docs/backlog.md`](docs/backlog.md), the ordered MVP backlog with acceptance criteria.
- Architecture decisions: [`docs/adr/`](docs/adr/) (index and how-to in its README), starting with [`0001-tech-stack.md`](docs/adr/0001-tech-stack.md).
- UI rules: [`docs/design-system.md`](docs/design-system.md).

## Claude Code workflow

- **`/feature #n`** or **`/feature FR-xx`** (`.claude/skills/feature/`) implements one backlog item: requirements → plan (wait for approval) → tests first → implement → `npm run check` → docs.
- A **PostToolUse hook** (`.claude/hooks/format-lint.mjs`) runs Prettier and `eslint --fix` on every file Claude edits. If lint errors remain, fix them before moving on.
- PRs follow `.github/pull_request_template.md` (FR/RN IDs, what changed, tests, screenshots).
- New technical decision → new ADR from `docs/adr/0000-template.md`.

## Commands

Node **26** (see `.nvmrc`). Run everything from the repo root.

```bash
npm install            # install all workspaces
npm run dev            # API on http://127.0.0.1:3210 + UI on http://127.0.0.1:5173 (open this one)
npm test               # all unit/integration tests (Vitest)
npm run lint           # ESLint
npm run typecheck      # tsc --noEmit in every workspace
npm run format         # Prettier (write); format:check to verify
npm run check          # lint + format:check + typecheck + test (run before saying "done")
npm run build          # build web (Vite) and server (tsup)
npm run e2e            # build, then Playwright E2E tests in e2e/ (ADR 0002; not part of check)
npm start              # run the built app on http://127.0.0.1:3210
npm run package:pilot  # build, then dist-pilot/color-bms-<version>.zip for the shop PC (#26)
npm run pilot:smoke    # the pilot package end to end (install, crash → restart, update, go-live, uninstall)
npm run package:installer  # Windows + Inno Setup 6: dist-installer/ColorBMS-Setup-<version>.exe (#24)
npm run installer:smoke    # Windows only: the real installer end to end (CI installer-windows)
npm run db:generate -w @color-bms/server -- --name <what_changed>   # new migration from schema.ts
```

Dev data lives in `apps/server/.data/` (git-ignored). Override it with `COLOR_BMS_DATA_DIR`.

Backups (#25, [ADR 0003](docs/adr/0003-pilot-backup.md)) go to `<OneDrive folder>/_backup-sistema/`. The folder is set in **Configurações** (FR-33, #20; the `settings` table, read through `SettingsStore` in `apps/server/src/modules/settings/`). `COLOR_BMS_ONEDRIVE_DIR` overrides it (dev and E2E; the field is then read-only). A pilot `<data dir>/config.json` with `{ "oneDriveFolder": "C:\\Users\\dono\\OneDrive\\Color" }` is imported once into `settings` when no folder is stored. Unset means no backup, and Início says so. Backups are `db_backup` items of the export queue (FR-31, #22, [ADR 0005](docs/adr/0005-backup-queue-and-restore.md)): written before the spreadsheets, then RN-13 retention (`backupsToDelete()` in core). The daily spreadsheets (#21) go to `<OneDrive folder>/AAAA/MM - Mês/Diária AAAA-MM-DD.xlsx`, and the monthly one (#28) to `…/Mensal AAAA-MM.xlsx` in the same folder (spec §7.2). Before pending migrations, a local backup goes to `<data dir>/backups/`. Restore (FR-32) is in **Configurações › Backup e restauração**: the request stages the file in `<data dir>/restore/` (marker `pending.json`), and `main.ts` restarts **in its own process**; `openAppDatabase()` (`src/startup/open-database.ts`) writes the safety copy to `<data dir>/backups/`, swaps the file, migrates and writes the audit row. Never swap `color.db` while it is open. Manual restore (when the system does not open): [`docs/pilot/restaurar-backup.md`](docs/pilot/restaurar-backup.md).

Pilot install (#26, [ADR 0004](docs/adr/0004-pilot-install.md), [`docs/pilot/install.md`](docs/pilot/install.md)): the zip's `.cmd` scripts only call `app\node\node.exe app\server\dist\pilot\cli.js <command>`. Put all logic and pt-BR messages in `apps/server/src/pilot/`, and keep the `.cmd` files ASCII. A Task Scheduler task starts `launcher.js` at logon, hidden; it restarts the server and writes `<data dir>/logs/`. Trial mode (`data-treino\`, `COLOR_BMS_TRIAL=1`) never backs up to OneDrive. Bump `apps/server/package.json` `version` for each pilot update.

Windows installer (#24, [ADR 0006](docs/adr/0006-windows-installer.md), [`docs/install/installer.md`](docs/install/installer.md)): `installer/color-bms.iss` only carries the pilot package. It unpacks it to `{tmp}` and runs `cli.js instalador` (install or update) and, on uninstall, `cli.js desinstalar`; keep the logic in `apps/server/src/pilot/`, not in Pascal. The installer's own few pt-BR texts (Start Menu names, the error boxes) live only in the `.iss` `[CustomMessages]` section; everything after it stays ASCII. An older installer refuses to replace a newer version (`Setup.exe /PERMITIRVERSAOANTERIOR=1` to do it on purpose). The `.iss` is UTF-8 with BOM and is checked by `apps/server/test/installer.test.ts`. Uninstall never deletes `data\`, `data-treino\`, `arquivo\` or `instalacao.json`. Releases: tag `vX.Y.Z` (= the server version) → `.github/workflows/release.yml` on `windows-latest`.

Go-live and the 2-week parallel period (#27, spec §9.5): start from [`docs/pilot/go-live-checklist.md`](docs/pilot/go-live-checklist.md). It links the owner guide (`guia-rapido.md`), the training session (`treinamento.md`), the daily comparison sheet (`conferencia.md`) and the CS-1 to CS-5 record (`resultado-piloto.md`). When the UI changes a flow, update `guia-rapido.md` too.

Release 0.7.0 (CR-001, #29–#34, spec §9.6): the upgrade visit follows [`docs/pilot/atualizacao-0.7.md`](docs/pilot/atualizacao-0.7.md); the owner's release notes are [`novidades-0.7.md`](docs/pilot/novidades-0.7.md). Its last migration (`0023_queue_monthly_spreadsheets_0_7`) queues every month's monthly spreadsheet once, reusing an item already open in the queue; a release that changes a file layout and wants old files rewritten does the same in its **last** migration.

## Repository structure

```
packages/core/   Pure TypeScript, no I/O: business rules (RN-xx), money, civil dates,
                 pt-BR formatters, Zod schemas shared by server and web.
apps/server/     Fastify API + SQLite (better-sqlite3 + Drizzle).
  src/db/          schema.ts, connection + pragmas, migration runner
  src/modules/     one folder per feature (health, audit, later sales, expenses, …)
  src/http/        cross-cutting HTTP concerns (host guard)
  migrations/      generated SQL migrations (committed)
apps/web/        Vite + React 18 + Tailwind 3 + shadcn/ui (design system from the landing page).
  src/components/ui/      shadcn components (only the ones we use)
  src/components/layout/  app shell, sidebar
  src/config/navigation.ts  main areas + Alt+N shortcuts
  src/pages/              one page per area
e2e/             Playwright E2E tests against the built app (one server + temp DB per worker)
installer/       Inno Setup script of the Windows installer (#24)
docs/            spec, ADRs, design system
```

## Conventions

- **Language:** code, comments, commits and docs in **English**. Every user-facing string is **pt-BR**.
- **Money is always integer cents** (`number`, safe integer) — never floats, never `parseFloat`, never `toFixed` for calculations. Format only at the edge with `formatCents()` from `@color-bms/core`. Rounding is half-up, per sale (spec §5).
- **Dates:** business dates are civil dates `"YYYY-MM-DD"` in **America/Sao_Paulo** (RN-15). Get today with `todayCivilDate()`. Instants (`created_at`, audit time) are ISO-8601 **UTC** strings. **Never** use `new Date("YYYY-MM-DD")`: it parses as UTC and lands on the previous day in São Paulo. Display with `formatCivilDate()` / `formatInstant()`. Move between dates with `addDays()`; filter instants by business day with `civilDayStartInstant()` (start of the day in São Paulo, as UTC).
- **Business rules live in `packages/core`** as pure functions. Cite the spec ID in code comments and test names, e.g. `// RN-07` and `it("RN-04: refund fee is proportional", …)`.
- **Validation:** Zod schemas in `packages/core`, used by both the server and the web app.
- **Database writes:** a business change and its audit row (FR-18) go in **one transaction**: call `recordAudit(tx, { entity, entityId, action, before, after, reason })` from `apps/server/src/modules/audit/audit.repository.ts` inside `db.transaction((tx) => …)`. In `before`/`after`, money keys end in `Cents` (`grossCents: 5000`) so the Auditoria screen shows them as R$.
- **After a day is closed:** `buildApp` queues the daily and monthly spreadsheets (FR-28, FR-29), queues a database backup (FR-31, a `db_backup` item), writes the queued items (the backup first, after yielding so the closing answers first), and then calls `buildApp({ onDayClosed })` (FR-08). A failure must never undo the closing.
- **Files for OneDrive go through the export queue** (`export_queue`, FR-30; `apps/server/src/modules/export/`, `buildApp({ exports })`). A failed item keeps a pt-BR error ("Backup pendente" on Início) and is retried every 5 minutes, at startup, on a new folder and on "Tentar agora". Layouts are pure models in `packages/core/src/export/` (`buildDailySpreadsheet`, `buildMonthlySpreadsheet`), rendered by ExcelJS in `xlsx-writer.ts`; every file is written with `writeFileAtomic()` (temp file + rename, §7.4). A day closing queues its daily file and its month's `Mensal AAAA-MM.xlsx` (#28, partial); a month closing queues the final monthly file before `onMonthClosed` (written after it); a month reopening rewrites it as partial. DB backups (#22) are `db_backup` items of the same queue (at most one open; a new request reuses it).
- **Time on the server:** never call `new Date()` in business code; use the `Clock` passed to the routes (`apps/server/src/clock.ts`). `COLOR_BMS_NOW` sets it only with `NODE_ENV=test` (ADR 0002). The UI gets today from `GET /api/today`.
- **UI:** follow `docs/design-system.md` (dense, keyboard-first, rainbow only as an accent).

## Workflow rules

1. **Plan before coding** for anything non-trivial; check it against the spec and the ADRs.
2. **Small PRs**: one feature or concern per PR.
3. **Write tests for every business rule** (NFR-11), named after its RN/FR ID.
4. Run **`npm run check`** (and `npm run build` if build config changed) before saying a task is done.
5. **Never edit a migration that has been applied/committed.** Change `schema.ts` and generate a new one.
6. New dependencies: free, mainstream, offline-capable (NFR-03, NFR-10). Keep the web majors (React 18, Tailwind 3, Vite 5, Zod 3) aligned with the landing page.
7. A significant technical decision gets a new ADR in `docs/adr/`.
