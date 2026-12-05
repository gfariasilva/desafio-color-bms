# CR-001, Step 1: Analysis of the owner's change request (ALTERAÇÕES_NO_SISTEMA.docx)

> Working notes for the CR-001 interview ([`01-entrevista.md`](01-entrevista.md)). They follow the same format as the original analysis ([`../../00-analise-documento.md`](../../00-analise-documento.md)). The spec changes will be written in Portuguese, keeping the owner's terms, as **spec v1.1**.
>
> **Baseline:** spec v1.0, release **0.6.0** (MVP complete and in use at the shop). "Today" in these notes means the code on `main` at that release.

## 0. The document, verbatim

```
ALTERAÇÕES NO SISTEMA:
- DEIXAR O SALDO INICIAL NA ABA VENDAS SE FOR POSSIVEL
- DEIXAR UM CAMPO LOGO APÓS O SALDO LIQUIDO DO DIA, COM UM CALCULO DE 3% EM CIMA DO VALOR
  (VALORES DESTINADOS A INVESTIMENTOS)
- NA ABA FECHAMENTO, DEMONSTRAR TAMBEM O SUBTOTAL DAS OUTRAS FORMAS DE PAGAMENTOS E O TOTAL DO DIA.
  ( ESTAS INFORMAÇÕES SÓ CONSTAM NA ABA RELATORIO)
EM DESPESAS:
- NAS ABAS:
    DESPESAS GERAIS
    DIVERSOS
    OUTROS FORNECEDORES, (ABRIR UM CAMPO EM QUE EU POSSA PREENCHAR QUAL FOI O FORNECEDOR/MATERIAL,
    QUE FOI DESTINADO AQUELA DESPESA)
- ABRIR UMA ABA EM GERAL COM O NOME:
    SUPRIMENTOS PARA IMPRESSAO
```

**The owner's vocabulary.** He says **"aba"** for every screen of the system ("aba Vendas", "aba Fechamento", "aba Relatório"), and **also for expense categories** ("nas abas Despesas gerais, Diversos…"). In the spec (§3), "aba" means only a **sales category**. In this CR, "aba" means a sidebar area or an expense category, depending on the item. The glossary must say that, or the owner and the spec will keep meaning different things.

## 1. Overview

| # | Change (short name) | Already in the system? | Size |
|---|---|---|---|
| C1 | Opening cash ("saldo inicial") on the **Vendas** screen | **Partly.** The troco inicial exists, but it is only seen and typed on **Fechamento**, at closing time. | S (show only) / **M** (type it in the morning) |
| C2 | A **3% "investimentos"** amount right after the day's net total | **No.** Nothing computes or stores it. | **M** (informative) / L (if it enters the saldo) |
| C3 | Per-method subtotals and the day total on **Fechamento** | **Partly.** The data exists: the day report (FR-19) and the daily .xlsx ("Resumo do dia") already show it. The closing screen shows only cash. | **S** |
| C4 | A **"fornecedor/material"** field in 3 expense categories | **Partly.** Every expense already has an optional **Descrição** (200 chars), shown on the day list, on the FR-21 report, and in both .xlsx files. It is neither labeled for this nor required. | **S** (label + required per category) / M (with a supplier list) |
| C5 | A new general-expense category **"Suprimentos para impressão"** | **Yes.** The owner can create it today in **Cadastros › Categorias de despesa** (FR-14). No code needed. | **XS** (data only) |

Total, with the recommended options: **~2 M + 2 S + 1 XS**. That is one release (0.7) of 4 or 5 small PRs, plus one upgrade visit to the shop PC.

---

## 2. C1: Opening cash ("saldo inicial") on the Vendas screen

### 2.1 Restated
On the **Vendas** screen, show the **saldo inicial** of the day. That is the cash in the till when the shop opens, called **troco inicial** in the system (§3). "Se for possível" marks it as a nice-to-have.

The text says "deixar … na aba Vendas" ("leave/put it on Vendas"). That reads two ways:
- **(a) Show it:** Vendas shows the troco inicial that will be used, read-only, so he does not have to open Fechamento to see it.
- **(b) Type it there:** the troco inicial is entered **on Vendas at the start of the day** (when he opens the till), not at closing. Fechamento then comes pre-filled with it.

The "SE FOR POSSIVEL" and the habit of the old daily spreadsheet (a "saldo inicial" cell at the top) suggest (b). It must be asked.

### 2.2 What it maps to
| Area | Today |
|---|---|
| FR-08 | The troco inicial is shown and typed **only in the closing form**: "pré-preenchido com o dinheiro contado no último fechamento, editável". |
| RN-07 | `Dinheiro esperado = Troco inicial + …`. |
| A-12 | The troco is pre-filled with the last count and can be edited. |
| FR-05 / Vendas screen | `SalesPage.tsx` + `DaySalesView.tsx`: the form, the tabs and the "Total do dia" card. No cash information at all. |
| Table `days` | `opening_cash_cents` exists, but **a row only exists after the first closing** ("No row means the day is open"). An `open` row with an opening cash means **a reopened day** (`openingCashSuggestion()` in `cash-closing.repository.ts`). |
| Daily .xlsx (§7.3) | "Resumo do dia › Fechamento de caixa" already has the "Troco inicial" line (only for a closed day). |

### 2.3 Already done?
- **(a) Show it:** the value already exists. The suggestion comes from `GET /api/days/:date/cash-closing` (`suggestedOpeningCashCents`, `suggestedFrom`), and a closed day has the stored value. This is **UI only**: one line on Vendas reusing an existing endpoint.
- **(b) Type it in the morning:** **not supported**. There is nowhere to store a troco for an open day that was never closed. The closing form is the only writer.

### 2.4 Ambiguities, edge cases, conflicts
1. **Show or type** (§2.1). This decides the size: S vs M.
2. **"Saldo inicial" may not be the troco.** It could also be a **running balance** carried over from the previous day ("saldo" of the business, not of the till), or the cash plus the bank. The spec has no daily balance concept, only the monthly saldo (RN-10). The default is the troco inicial, but it must be confirmed.
3. **(b) The troco typed in the morning differs from yesterday's count.** For example, yesterday he counted R$ 250,00 and this morning he types R$ 300,00. Today that difference is silent: the troco is editable and nobody asks why. That is the **suprimento** question (Q-08, still open: "Não existe"). Does the system warn about it, or ask for a reason?
4. **(b) Morning vs closing.** If he types R$ 300,00 in the morning and changes it to R$ 280,00 in the closing form, which value is kept? Is the closing field still editable, or locked to the morning value?
5. **(b) He forgets** to type it in the morning. The closing must still work, as today (pre-filled with the last count, A-12).
6. **(b) A-15 and month closing.** Saving only a troco **must not count as movement**. Otherwise, a day with a troco but no sales would need closing (A-15), would block the month closing (RN-14, FR-16) and would raise the "Dia não fechado" alert (FR-27).
7. **(b) A reopened day** (FR-09) keeps its stored troco. Today, `suggestedFrom = the day itself` means "reopened". With (b), an open row with a troco means either "reopened" or "typed this morning". The repository must tell them apart, for example with a flag or by checking `closed_at`.
8. **(b) Date picker on Vendas.** Vendas can show a past date. Can he set the troco of a past open day from there? Of a closed day, no (RN-14).
9. **(b) Audit (FR-18).** Typing or changing the troco is a write. It needs an audit row (`entity: day`, new action, e.g. `set_opening_cash`), in the same transaction.

### 2.5 Impact
| Area | (a) Show only | (b) Type in the morning |
|---|---|---|
| Data / migrations | None. | None required: `days` already allows `status = open` with `opening_cash_cents`. Telling "reopened" from "set this morning" apart may need **one new nullable column** (e.g. `opening_cash_set_at`), which means one additive migration. |
| Closed days / months | None. Closed days show their stored troco. | None. Past days keep their stored closing. Only open days can be written (RN-14). |
| Reports / dashboards | None. | None. FR-19 already shows the troco of a closed day. |
| xlsx (§7.3) | None. | None. The line already exists. |
| Audit | None. | New action on `day` (+ Auditoria screen label). |
| Rules | None. | A-12 changes ("o troco digitado em Vendas, senão o último contado"). FR-08 changes (where the troco comes from). RN-07 is unchanged. |
| Tests | Web test for the line on Vendas. | Core rule for the suggestion order, repository tests (A-15, month closing, reopened day), web tests, an E2E test (type in the morning → close the day). |
| Docs | `guia-rapido.md` (Vendas). | `guia-rapido.md` (the daily routine changes: troco in the morning). |

### 2.6 Size
**(a) S. (b) M.**

---

## 3. C2: 3% "destined to investments", right after the day's net

### 3.1 Restated
Right **after the "saldo líquido do dia"**, add a field showing **3% of that value**, labeled as money set aside for **investments** ("valores destinados a investimentos").

### 3.2 What it maps to
- There is **no "saldo líquido do dia"** in the system. The closest things are:
  - **(i) Líquido of the day's sales.** The **"Total do dia"** card at the bottom of Vendas (FR-05, RN-05) shows `Bruto · Taxa · Líquido`. "Logo após" fits that card, which is the last thing on the screen. **Most likely.**
  - **(ii) A daily saldo, like RN-10 for one day:** `Entradas brutas − Taxas − Despesas pagas no dia`. The spec has this only per month (FR-23).
  - **(iii) A cash-flow saldo:** `Saldo inicial + Entradas − Saídas`. This fits C1 if the old spreadsheet had a "saldo inicial … saldo líquido" block. It mixes the till with card income, which the system keeps apart.
- **No rule exists for it** (new RN). **No setting exists for the %** (`settings` has `oneDriveFolder`, `cashDifferenceLimitCents`, `dueSoonDays`).
- If it must also appear per month: FR-20 / FR-23 (Resumo mensal) and the monthly .xlsx "Resumo" sheet.

### 3.3 Already done?
**No.** Nothing computes or shows it.

### 3.4 Ambiguities, edge cases, conflicts
1. **The base:** (i), (ii) or (iii) above. This is the most important question in the CR. With (ii), a day with a big expense (rent paid on the 10th) has a negative base.
2. **Informative, or an actual deduction?** "Destinados a investimentos" can mean:
   - **Informative:** "3% of today's net is what I should put away". Nothing else changes. **Recommended.**
   - **A reserve that leaves the saldo**, i.e. `Saldo mensal = … − Reserva para investimentos`. That **changes RN-10** and A-05, so it touches FR-23, FR-24 (dashboard Saldo), the monthly .xlsx, and the CS-3 comparison method.
   - **An actual movement of money**, for example cash taken from the till to an investment account. That is a **sangria** (FR-07) or a transfer, and it affects RN-07 only if it leaves the till.
3. **Fixed 3% or configurable?** If the % can change, **past days must not change** (the same principle as the fee table, FR-02 / spec §6.3). Options:
   - computed with the % in force on that date (a small history table, like `card_fees`, with "vigente desde");
   - stored when the day is closed (like `expected_cash_cents`).
   The default: a configurable % in Configurações, with a "vigente desde" date so history never changes.
4. **Negative or zero base.** A day with only estornos, or a negative base in (ii): show R$ 0,00, or a negative amount? Default: **R$ 0,00 when the base ≤ 0** (you do not "invest" a loss).
5. **Rounding.** The spec says half-up, **per sale, never on totals**. This is a percentage of a total, so it needs an explicit rule: `round_half_up(base × 3 ÷ 100)` per day. The **month amount** (if shown) is either the Σ of the daily amounts or 3% of the month base. They differ by a few cents, and only one can be "the" number. Default: **Σ of the daily amounts**, so the month matches the days.
6. **Where it shows.** Vendas, as asked. Probably also on the closing screen and the day report, and in the daily .xlsx "Resumo do dia"? With a month total in Resumo mensal and the monthly .xlsx? The more places, the bigger the change. Each place must give the same number (FR-19: "os valores coincidem com a planilha diária").
7. **An open day changes all day**, since the base grows with each sale. That is expected for an informative number. Only a **closed** day's amount is final.
8. **Days closed before 0.7.** If the amount is computed (not stored), old days get one retroactively, using the % in force on their date. If it is stored at closing, old days have none ("—"). Old .xlsx files are **not** rewritten either way (see §8).

### 3.5 Impact
| Area | Informative (recommended) | Enters the saldo |
|---|---|---|
| Data / migrations | A new setting key (no migration), or a small `investment_rates` table (rate_ppm, valid_from) for history. That table is one additive migration seeded with 3% from the go-live date. | Same, plus FR-23 / RN-10 changes. |
| Closed days / months | None if computed from the history. Past months' totals are unchanged. | **Closed months' saldo would change** unless it is stored, which breaks the CS-3 comparison already signed off. Not recommended. |
| Reports | FR-19 (day) and FR-23 (Resumo mensal) gain one informative line, if wanted. | FR-23 saldo, FR-24 dashboard saldo. |
| Dashboards | None. | FR-24 "Saldo" changes. |
| xlsx (§7.3) | "Resumo do dia" (+1 line), and "Resumo" of the monthly file (+1 line), if wanted. | Same, plus the saldo formula. |
| Audit | Changing the % is a settings change (FR-18 already covers "configurações"). | Same. |
| Tests | A new RN with tests (base, rounding, ≤ 0, rate history), the layout tests of both spreadsheets, and web tests. | Plus every test of RN-10, FR-23 and FR-24. |

### 3.6 Size
**M** as an informative line with a configurable % (core rule + setting/history + Vendas + day report + exports). **L** if it changes the saldo.

---

## 4. C3: Fechamento shows the subtotal of the other payment methods and the day total

### 4.1 Restated
On **Fechamento**, besides the cash lines (RN-07), show the **subtotal of each other payment method** (Débito, Crédito, PIX/Depósito, Boleto) and the **total of the day**. Today he must open **Relatórios › Dia** to see them.

### 4.2 What it maps to
- **FR-08** (closing screen): lists troco, cash sales, till expenses, sangrias, expected, counted, difference. **Only cash.**
- **FR-19** (day report): has the matrix `aba × forma` with `methodTotals` and `total` (gross, fee, net), built by `packages/core/src/reports/day-report.ts`.
- **Daily .xlsx "Resumo do dia"**: already has the per-method totals and the day total.
- UI: `ClosingPage.tsx`, `CashClosingForm.tsx` (open day), `ClosedDaySummary.tsx` (closed day).

### 4.3 Already done?
**Partly.** All the numbers exist and are tested (RN-05). Only the **closing screen** does not show them. **No new rule, no migration.**

### 4.4 Ambiguities, edge cases, conflicts
1. **Gross, net, or both?** The closing is about cash, but he compares the card totals with the machine apps, which show gross and net. Default: **Bruto, Taxa and Líquido per method**, like the day report, in a compact table.
2. **Per method only, or also per machine?** Comparing with the PagSeguro and Mercado Pago apps works better per machine (Débito PagSeguro, Débito Mercado Pago…). That is **not** in the day report today. Default: **per method only**, as asked; per machine is a Phase 3 idea (spec §9.3, "taxas por maquininha").
3. **"Dinheiro" appears twice.** Cash is in the RN-07 block and would also be in the methods table. That is fine if both use the same number: cash sales net of estornos (RN-07 uses gross cash; for Dinheiro, gross = net, since there is no fee).
4. **"Total do dia"** must be the RN-05 total (gross of all methods). It is **not** the expected cash. The screen must keep the two clearly apart (separate card and heading), or the owner may compare the counted cash with the day total.
5. **Open vs closed day.** Open: live numbers (they change as sales come in). Closed: the numbers of the closed day. Both come from the same rows, so no stored copy is needed (§6.3).
6. Inactive methods with movement are listed (same rule as the matrix).

### 4.5 Impact
- **Data / migrations:** none. **Closed days / months:** none (read-only view). **Reports, dashboards:** none. **xlsx:** none (already there). **Audit:** none (read-only).
- **API:** either the closing response embeds the per-method totals, or the page also calls `GET /api/reports/day/:date`. Embedding keeps one request and one source.
- **Tests:** web tests (open and closed day), one acceptance test that the closing screen totals equal the FR-19 totals.
- **Docs:** `guia-rapido.md` (Fechamento).

### 4.6 Size
**S.**

---

## 5. C4: A "fornecedor/material" field in Despesas gerais, Diversos and Outros fornecedores

### 5.1 Restated
When an expense is entered in the categories **"Despesas gerais (loja)"**, **"Diversos"** and **"Outros fornecedores"**, there must be a field to say **which supplier or material** the expense was for.

### 5.2 What it maps to
- **FR-06** (expense form): fields Data, Categoria, Descrição (optional), Valor, Meio, Do caixa.
- **FR-14** (categories): name, group, order, active. **No per-category options.**
- **RN-08 / A-08**: one category per expense, categories independent.
- Seeded categories (RN-12, migration `0003_seed_categories.sql`):
  - `Despesas gerais (loja)` (general group, name_key `despesas gerais (loja)`);
  - `Diversos` (general);
  - `Outros fornecedores` (suppliers group).
- Table `expenses.description` (text, ≤ 200, nullable). It is shown in:
  - the day list (`DayExpensesTable`);
  - the FR-19 report outflows;
  - the FR-21 drill-down;
  - the daily .xlsx "Saídas" (column "Descrição");
  - the monthly .xlsx "Despesas gerais" (list of every entry).

### 5.3 Already done?
**Partly. The field exists**: **Descrição**, optional, free text, on every category, already in the reports, the exports and the audit (part of the expense's before/after). What is missing is that:
- it is **not labeled** as "fornecedor/material" (he may not have noticed it, or not seen it as the place for this);
- it is **not required** in those 3 categories.

So the smallest answer could be **no code at all**: show him the Descrição field. That is why the first interview question must find out whether he **knows the field exists** and what it lacks.

### 5.4 Ambiguities, edge cases, conflicts
1. **"Despesas gerais"** here means the **category "Despesas gerais (loja)"**, not the whole type "despesas gerais" (every non-fixed expense). It is listed next to two other categories, which supports that reading. Still, confirm it, since the spec uses "Despesas gerais" for both (§3, FR-21).
2. **Required, or just available?** "Abrir um campo em que eu possa preencher" = "a field where I **can** fill in". That reads as optional, but a field that is optional and unlabeled is what he already has. Default: **required in those categories**, with the label "Fornecedor/material".
3. **One field or two?** "Fornecedor/material" could be one text ("Kalunga – papel A4") or two (fornecedor + material). Default: **one field** (he wrote it with a slash).
4. **Separate from Descrição, or the same column?**
   - **Reuse `description`** and relabel it in those categories. No migration, and old data shows up right away. **Recommended.**
   - **A new column `supplier_detail`**: a migration, a new column in the exports, two text fields on the form.
5. **Hard-coded to 3 names, or a per-category option?** Hard-coding by name breaks if he **renames** a category (FR-14 allows it, and history is linked by ID). Recommended: a **per-category option** in Cadastros, "Pedir fornecedor/material", set by migration on those 3 categories **by seeded name_key** (and skipped if the owner already renamed or deleted them), and editable by the owner. Then "Suprimentos para impressão" (C5) can use it too.
6. **Old expenses** in those categories have no detail. The rule applies only when an expense is **saved** (created or edited). Untouched old rows stay as they are. Editing an old row will ask for the detail. Default: yes, since he is touching it anyway.
7. **Typing the same supplier in different ways** ("Kalunga", "kalunga", "KALUNGA papel") makes any per-supplier total useless. Does he want **totals per fornecedor/material** inside a category (FR-21)? If yes, it needs suggestions from earlier entries (autocomplete), or a real supplier list. Default: **autocomplete from the earlier values of that category, no per-supplier totals** in 0.7.
8. **A conflict with A-08 / RN-08 (one category per expense).** In "Outros fornecedores", he might type "Kalunga", which is also its own category. That is the double classification the original interview ruled out (Q11). Default: a **soft warning** when the text matches the name of another category ("Kalunga já é uma categoria. Lançar em Kalunga?"), without blocking.
9. **Is the list of 3 categories complete?** Maybe he also wants it in "Despesas moto", for example. The per-category option (item 5) solves this without new releases.

### 5.5 Impact
| Area | Impact |
|---|---|
| Data / migrations | **One additive migration**: `expense_categories.requires_detail` (boolean, default false), plus a data update for the 3 seeded categories (by name_key). Existing expenses are untouched. No DB CHECK on `description`, because old rows would fail. The rule lives in Zod (core) and the repository. |
| Closed days / months | None. Closed records cannot be edited (RN-14), and old rows stay valid. |
| Reports | FR-21 drill-down: the column header could say "Descrição / fornecedor". No totals change. |
| Dashboards | None. |
| xlsx (§7.3) | Optional: rename the "Descrição" column header to "Descrição / fornecedor-material" in "Saídas" and in "Despesas gerais". Layout tests change. |
| Audit | No new action. The detail is part of the expense before/after (as `description` is today), and the category option is a category change (FR-18). |
| Tests | Core schema (required per category), repository (create/edit; an old row being edited), categories (the new option, the migration that sets it on the 3 seeded rows), web (label, required, autocomplete), E2E. |
| Docs | `guia-rapido.md` (Despesas), Cadastros help. |

### 5.6 Size
**S** (option per category + required + label, reusing `description`). **M** with a supplier list, or with totals per supplier.

---

## 6. C5: A new general-expense category, "Suprimentos para impressão"

### 6.1 Restated
Create a new expense category named **"Suprimentos para impressão"** in the **Geral** group ("abrir uma aba em geral").

### 6.2 What it maps to
- **FR-14** (create a category), **RN-12** (initial categories), table `expense_categories` (group `general` | `suppliers`).

### 6.3 Already done?
**Yes, in the product.** **Cadastros › Categorias de despesa › Nova** does exactly this today, with no code, no release and no migration. That makes C5 a **data task**:
- **Option A:** the owner, or the developer during the upgrade visit, creates it in Cadastros. **Recommended.**
- **Option B:** a seed migration in 0.7 (`INSERT … WHERE NOT EXISTS name_key`), so it is there after the upgrade. It must skip itself if he already created it, or the unique `name_key` stops the migration and the app does not start.

### 6.4 Ambiguities, edge cases, conflicts
1. **Expense or sale?** It sits under "EM DESPESAS", so it is an expense category. A sales aba with that name would not fit, because the shop already sells toner and cartridges in their own abas.
2. **"Em geral"**: the **Geral** group (vs "Fornecedores de materiais"). Confirm, because printing supplies are bought from suppliers, which suggests the other group.
3. **A conflict with A-08 / RN-08.** Toner bought at Nova Supri: "Suprimentos para impressão" or "Nova Supri"? Today the supplier categories are per **supplier**; this one is per **kind of material**. Both lists now overlap, and the same purchase can fit two categories. **He must choose a rule**, for example "printing supplies always go to Suprimentos para impressão, whoever sells them; the supplier goes in the fornecedor/material field" (which links C5 to C4). Without a rule, the per-category totals are not comparable from month to month.
4. **History.** Past printing-supply expenses stay in the categories they were entered in. **No reclassification**: closed months are locked (RN-14), and the CS-3 totals were already checked. Comparisons per category (FR-21) will show a break in the month the new category starts. Fine, but tell him.
5. **Position in the list.** Where it goes in the order (FR-14 lets him reorder).
6. **Does it ask for fornecedor/material** (C4)? Probably yes; see item 3.

### 6.5 Impact
- **Data:** one row in `expense_categories` (and its audit row, if created in Cadastros). With Option A, **no migration**.
- **Reports and exports:** it shows up automatically as a new line in FR-21 and in the monthly .xlsx from its first entry on. Months without entries are unchanged.
- **Closed days / months, dashboards:** none.
- **Tests:** none for Option A. For Option B, a migration test (fresh DB, DB where it already exists).
- **Spec:** RN-12 describes the **initial** list. A category created by the owner is not a spec change. Option B adds it to RN-12 for new installs.

### 6.6 Size
**XS** (Option A, no code). S with a seed migration.

---

## 7. Implicit requirements (assumed but not written)

- **A release and an upgrade visit.** 0.7.0 goes in through the installer (#24). Migrations run **after the automatic pre-migration backup** (`<data dir>/backups/`). The upgrade checklist needs: backup confirmed, install, a check of every C1–C5 change on the real data, and creating the category if Option A.
- **The owner guide** (`docs/pilot/guia-rapido.md`) changes for Vendas (C1, C2), Fechamento (C3) and Despesas (C4). CLAUDE.md requires it when a flow changes.
- **The audit log** must cover each new write: the troco typed in the morning (C1, if b), the % setting (C2), and the category option (C4).
- **Keyboard flow (NFR-05, CS-2, CS-4).** C1(b) and C4 add fields to forms that have time budgets (sale ≤ 10 s, closing ≤ 3 min). The sale form must not lose its focus order (Valor → Aba → Forma → Enter). The troco field must not be in that path.
- **Exports stay in step with the screens** (FR-19 and FR-23 say "coincidem"). Every new line on a screen (C2) must reach the matching .xlsx in the same release.

## 8. Cross-cutting impact

| Topic | Notes |
|---|---|
| **Migrations** | At most 2 additive migrations: `expense_categories.requires_detail` + data (C4); `investment_rates` or a setting (C2); maybe `days.opening_cash_set_at` (C1-b). **No edits to applied migrations** (CLAUDE.md rule 5). Each must work on the shop DB with ~1 month of real data and must be idempotent against data the owner typed (C5). |
| **Closed days and months** | No change makes a closed record editable. No stored total changes. C2 is the only one that could change past numbers: if it enters the saldo, or if a % change rewrites history. Both are avoided by the recommended options. |
| **Already exported .xlsx files** | Files are rewritten only on a day or month closing (FR-28, FR-29). Old files **keep the old layout**: no 3% line, the old column header. Recommendation: **no backfill**. Optional: a one-off "regenerate the current month's monthly file" at the upgrade, so the current month shows the new lines. |
| **Reports / dashboards** | Unchanged except for the informative lines of C2 (if wanted) and the column header of C4. The dashboards change only if C2 enters the saldo. |
| **Audit** | New actions: C1-b (`day` opening cash), C2 (setting), C4 (category option). Auditoria screen labels in pt-BR. |
| **Spec IDs** | New IDs are added, never reused (proposal, final in Step 3): FR-35 (troco on Vendas, if b), FR-36 (investment amount), RN-16 (investment amount formula), A-19 onwards; FR-06, FR-08, FR-14, FR-19, FR-23, §6.1, §7.3 and A-12 edited in place; Q-12 onwards for the owner's open points. |
| **Tests** | Each new RN/FR gets tests named after its ID (NFR-11). The xlsx layout tests and the E2E daily cycle are updated. |

## 9. Default assumptions (if nobody answers)

1. **C1**: "saldo inicial" = **troco inicial**. It is **shown** on Vendas (read-only: the stored value for a closed day; for an open day, the suggestion with its source), with a link to Fechamento. Typing it in the morning is the next step, only if he confirms he wants it.
2. **C2**: base = **Líquido of the day's sales** (the "Total do dia" card). Amount = `round_half_up(líquido × 3%)`, **R$ 0,00 when líquido ≤ 0**. **Informative only**: it does not change the saldo, the caixa or the dashboards. The % is configurable (default 3%), with "vigente desde", so history never changes. It is shown on Vendas, Relatório do dia and Resumo mensal (Σ of the days), and in both .xlsx files.
3. **C3**: Fechamento shows a "Vendas do dia por forma de pagamento" table (Bruto, Taxa, Líquido) and the Total do dia, for open and closed days, **separate from the cash block**.
4. **C4**: reuse **Descrição**. A new per-category option "Pedir fornecedor/material" is set on the 3 categories by migration. The field is labeled **"Fornecedor/material"** and **required** in those categories, with autocomplete from earlier entries, a soft warning when it matches another category's name, and no per-supplier totals.
5. **C5**: created in **Cadastros** during the upgrade (Option A), in the **Geral** group, with "Pedir fornecedor/material" on. Rule: **every printing supply goes to this category, whatever the supplier**. No reclassification of history.
6. **Delivery**: one release, **0.7.0**, through the installer, after the pre-migration backup. No backfill of old .xlsx files.
