# CR-001 · Step 1: Analysis of the owner's change request (ALTERAÇÕES_NO_SISTEMA.docx)

> Working notes for the CR-001 interview, written the same way as [`../../00-analise-documento.md`](../../00-analise-documento.md). The spec changes (version 1.1 of [`docs/spec.md`](../../spec.md)) are written in Portuguese and keep the owner's terms. Baseline: spec 1.0, system **v0.6.0** in use at the shop since the pilot (backlog #1–#28 done).
>
> Proposed IDs (FR-35…, RN-16…, A-19…, Q-12…) are **tentative** until the spec is updated. Existing IDs are never renumbered or reused.

## 0. The request, as written

The owner's document has two blocks (quoted in pt-BR, as sent):

**ALTERAÇÕES NO SISTEMA**
1. "Deixar o saldo inicial do caixa na aba “vendas”, no canto superior direito da aba"
   - "Deve ser um campo de “input”, ou seja, esse valor deve ser salvo (e também alterável) para que a informação não se perca durante o decorrer do dia;"
   - "Deixar esse input onde hoje o campo está na aba Fechamento também, mas com a mesma lógica (valor deve ser salvo e alterável)."
2. "Nas abas de relatório (Relatório do dia, Mês – Entradas e Resumo mensal), adicionar uma taxa de desconto de 3% do valor final. Esse desconto de “3%” deve ser destinado a investimentos:"
   - "OBS: essa taxa de desconto de investimentos deve ser customizável, sendo possível alterar para cada mês (o padrão deve ser sempre 3%)."
3. "Na aba “Fechamento” (fechamento diário do caixa), deve haver uma linha destinada a exibir o total do dia para cada forma de pagamento cadastrada:"
   - "O fluxo do usuário é: Entrar no fechamento, verificar o dinheiro do caixa (o que já está sendo feito hoje), verificar o total de cada forma de pagamento → Caso haja diferença em alguma, abrir o relatório, verificar se houve alguma falha no cadastro de alguma venda → Se houve, abrir aba de vendas e fazer os ajustes necessários"

**EM DESPESAS**

4. "Possibilitar a criação de “subcategorias” para uma categoria de despesa"
   - "Exemplo: foi gasto 50 reais com produtos de limpeza para a loja; Esse valor entraria numa subcategoria “Limpeza” para a categoria “Despesas Gerais (loja)”"
5. "Adicionar uma coluna na tabela “Fornecedores de materiais” chamada “Categoria”"
   - "A ideia é permitir que os fornecedores sejam (nos relatórios, dashboards, ...) agrupados também por categoria (fornecedores de toners, papelaria, etc.)"
   - "Deve haver uma aba em “Cadastros” para “Categorias de fornecedores”"

The "aba" in the request means a **screen/page** of the system ("aba vendas", "aba Fechamento", "abas de relatório", "aba em Cadastros"), not a sale tab (§3 Glossário). The spec must not mix the two meanings.

## 1. Summary

| # | Change | Already in v0.6.0? | Main areas touched | Size |
|---|---|---|---|---|
| C1 | Opening cash ("saldo inicial do caixa") saved during the day, on Vendas and Fechamento | **Partly**: the field exists only on Fechamento, pre-filled (A-12), and is saved only when the day is closed | FR-08, A-12, RN-07, RN-14; `days`; Vendas, Fechamento; audit | **M** |
| C2 | Investment reserve, 3% by default, editable per month, on 3 reports | **No** | FR-19, FR-20, FR-23, RN-10 (maybe), §7.3 both files; `months`; audit; export queue | **M–L** (depends on the base and on whether it changes the Saldo) |
| C3 | Day total per payment method on Fechamento | **Partly**: the totals exist on Relatório do Dia (matrix footer) and Vendas (per tab); Fechamento shows only cash | FR-08, FR-19, RN-05; Fechamento page; links between pages | **S** (display only) to **M** (per machine, or with "conferido" inputs) |
| C4 | Subcategories of an expense category | **No** (only fixed-expense templates have a free-text `subgroup`) | FR-06, FR-14, FR-21, RN-08, A-08, §6.1, §7.3 both files; new table + column; audit | **M–L** |
| C5 | Supplier categories ("Categorias de fornecedores") as a column of the Fornecedores table, with its own Cadastros page | **Partly**: the "Fornecedores de materiais" table exists (Cadastros › Categorias de despesa, group `suppliers`); no classification of suppliers | FR-14, FR-21, RN-12, §6.1, §7.3 monthly file; dashboards (none show expenses by category today); new table + column; audit | **M** (+ **M** if a new dashboard is wanted) |

None of the five can be met by configuration alone. C3 is the closest: the owner can already see the totals per payment method on **Relatórios › Dia** (the matrix footer), so the flow he describes works today with one extra click; what is missing is having them on the Fechamento screen.

Suggested order (smallest risk to the daily routine first): **C3 → C1 → C4 → C5 → C2**. C2 has the most open questions and touches the saldo, so it should go last, after the interview settles it.

---

## 2. C1 — Opening cash on Vendas, saved and editable

### 2.1 Restated
- On **Vendas**, top right, show an input "Saldo inicial do caixa" for the day.
- The value is **saved** as soon as it is typed (not only at closing) and can be **changed** during the day.
- On **Fechamento**, the existing "Troco inicial" field becomes the same saved value: what is typed on one screen appears on the other.

### 2.2 Maps to
| Item | Today (v0.6.0) |
|---|---|
| §3 Glossário "Troco inicial" | "Dinheiro que já estava no caixa no início do dia." The owner calls it **"saldo inicial do caixa"**. Same concept. |
| FR-08 | "troco inicial: pré-preenchido com o dinheiro contado no último fechamento, editável" — shown only on the closing screen. |
| A-12 | Pre-filled with the counted cash of the last closing; editable. |
| RN-07 | `Dinheiro esperado = Troco inicial + …`. Unchanged formula; only **when** the term is stored changes. |
| RN-14 | Nothing can be changed on a closed day. Applies to the opening cash too. |
| Table `days` | Already has `opening_cash_cents`. "No row means the day is open"; an `open` row already exists after a reopening (FR-09). |
| Code | `cash-closing.repository.ts` (`openingCashSuggestion`, `closeDayInTransaction` stores the value only when closing); `CashClosingForm.tsx` (field, focus starts there); `SalesPage.tsx` (`PageHeader` has no right-side slot). |

### 2.3 What the system already does
- The field, its A-12 suggestion and its storage (`days.opening_cash_cents`) exist.
- A **reopened** day already keeps its opening cash and suggests it again (`suggestedFrom` = the day itself, #10).
- What is missing: saving it **before** the closing, an endpoint to do so, and the field on Vendas.
- Likely reason for the request: today the value lives only in the form until "Fechar dia"; if the owner counts the till in the morning, the number is lost when the page is left or the PC restarts.

### 2.4 Ambiguities
1. **Which date does the Vendas field belong to?** The Vendas page can show an earlier day (to find a sale to refund). Options: the field follows the page's date, or it is always **today**.
2. **Suggestion vs saved value (A-12).** When nothing is saved yet, should the field show the last counted cash **as a suggestion** (not saved until confirmed), save it **automatically**, or stay **empty**? Today's closing pre-fills it.
3. **When is it saved?** On Enter / leaving the field (blur), or with an explicit "Salvar" button. The Vendas keyboard flow (valor → aba → forma → Enter, CS-2) must not be disturbed: focus must stay on Valor.
4. **Name.** "Saldo inicial do caixa" (owner) vs "Troco inicial" (spec, screens, xlsx, guide). Rename everywhere, or keep one name and use the other as a hint?
5. **Should Vendas also show "dinheiro esperado agora"** (opening + cash sales − cash expenses − sangrias)? Not asked, but it is the natural next question once the opening cash sits next to the sales. Treat as out of scope unless the owner wants it.

### 2.5 Edge cases and conflicts
- **Previous day closed late.** The morning value is typed before yesterday is closed: the A-12 suggestion is stale or missing. Once a value is saved, a later closing of the previous day must **not** overwrite it. Should the system warn when the saved opening cash ≠ the previous day's counted cash? (Possible new alert, or a hint on Fechamento.)
- **Previous day reopened and re-closed with another count.** Same question: no cascade by default.
- **Closed day:** read-only on both screens (RN-14), as today's closed summary.
- **Future date:** refused (RN-15).
- **Day with opening cash but no movement:** still does not need a closing (A-15). A saved opening cash alone must **not** count as movement (`MOVEMENT_DATES_SQL` stays as is), or every Sunday with a typed value would appear in "Dia não fechado".
- **Two screens open** (Vendas and Fechamento in two tabs): the closing already refuses with 409 `cash_changed` when the expected cash it showed is stale; a change to the opening cash must be part of that check (today the opening cash comes from the request, so a stale Fechamento form could overwrite a newer value typed on Vendas).
- **Clearing the value** (empty field): allowed while the day is open? Then the closing requires it again (first-day rule of FR-08).
- **Negative value:** refused (today's `closeDayInputSchema` rule applies).
- **Conflict with FR-08's first-day criterion** ("o troco inicial vem vazio e deve ser digitado"): still true when nothing is saved.

### 2.6 Impact
| Area | Impact |
|---|---|
| Data / migrations | **No schema change** expected: `days.opening_cash_cents` on an `open` row. Possibly a nullable `opening_cash_saved_at` if the UI must tell "saved" from "suggested" (or derive it: an `open` row with a value = saved). Existing closed days unchanged. |
| Closed days / months | Read-only. No change to stored closings. |
| Reports | Relatório do Dia shows the closing only when closed; it could show the saved opening cash of an open day (optional). |
| Dashboards | None. |
| xlsx (§7.3) | None: "Troco inicial" is already in "Resumo do dia". Only if the label is renamed. |
| Audit (FR-18) | New audit rows: entity `day`, action `update` (new for `day`), `before/after: { openingCashCents }`. One row per change; consider skipping a save that changes nothing (as sales do). |
| Tests | Core: none new unless a mismatch rule is added. Server: save/clear/lock/future, A-12 with a saved value, closing uses the saved value, `cash_changed` with a stale opening cash. Web: Vendas field (keyboard focus unchanged), Fechamento field. E2E: type on Vendas → see it on Fechamento → close. CS-2 E2E budget must stay green. |
| Owner docs | `guia-rapido.md` (Vendas and Fechamento sections), `treinamento.md`. |

### 2.7 Proposed spec placement
- **FR-08** edited in place: the troco inicial is the day's saved value; editable while open.
- New **FR-35 — Saldo inicial do caixa (troco inicial) na tela de Vendas**.
- **A-12** edited (suggestion vs saved), glossary entry "Troco inicial" gains the synonym.

**Size: M.** One endpoint, two UI placements, audit, A-12 change, tests and E2E.

---

## 3. C2 — Investment reserve ("taxa de investimentos"), 3% by default, per month

### 3.1 Restated
- On **Relatório do Dia**, **Mês – Entradas** and **Resumo mensal**, add a line that takes **3% of the "valor final"** and shows it as money set aside for **investments**.
- The percentage can be **changed per month**; a month that was not changed uses **3%**.

### 3.2 Maps to
| Item | Today (v0.6.0) |
|---|---|
| FR-19 Relatório do Dia | Matrix with "Total do dia" (bruto, taxa, líquido). No "valor final" line. |
| FR-20 Mês – Entradas | Ends with "Entrada mensal (bruta)", "(−) Taxas de maquininha", "Líquido do mês". |
| FR-23 Resumo mensal | Ends with "Saldo mensal" (RN-10). |
| RN-10 | `Saldo mensal = Entrada mensal (bruta) − Taxas do mês − Total geral de despesas`. |
| FR-24 / FR-26 dashboards | Use RN-10's Saldo (FR-24) and gross − expenses (FR-26). |
| Rounding (§5) | "Todos os arredondamentos usam meio para cima … sempre por venda, nunca sobre totais." |
| Table `months` | One row per month that was closed or had fixed expenses generated; "no row means open". |
| §7.3 | Daily "Resumo do dia"; monthly "Entradas" and "Resumo". |
| Settings (FR-33) | Key/value table; no per-month setting exists. |

### 3.3 What the system already does
Nothing. No percentage applied to totals exists; the only rates are card fees (`ratePpm`, per sale).

### 3.4 Ambiguities (the biggest of the CR)
1. **What is the "valor final" (the base)?** Each screen ends on a different number:
   - Relatório do Dia: total bruto or total líquido of the day;
   - Mês – Entradas: Entrada mensal (bruta) or Líquido do mês;
   - Resumo mensal: **Saldo mensal** (entradas − taxas − despesas).
   3% of the gross income and 3% of the saldo are very different amounts (e.g. R$ 1.500 vs R$ 150 on a R$ 50.000 month with R$ 5.000 saldo). The same base must be used on all three screens, or the three numbers will not agree.
2. **Is it a deduction from the Saldo?** "Taxa de desconto" suggests the reserve is subtracted: a new line "(−) Reserva para investimentos" and a "Saldo após investimentos" (or "Saldo disponível"), with "Saldo mensal" kept as today. Or the Saldo itself changes (RN-10 changes), which also changes the FR-24 dashboard and every past month.
3. **Is it only a calculation, or a real movement?** Does the owner actually transfer the money to an investment account? If yes, does he want to record that it was done (paid/not paid, date, amount actually moved)? If it is a real outflow, should it count as an expense or as an internal movement like a sangria?
4. **Where is the rate edited?** On Resumo mensal (next to the line), on Mês – Entradas, or in Configurações with a per-month table.
5. **"O padrão deve ser sempre 3%"**: a fixed 3% (code constant), or a default the owner can change in Configurações (then which months does a new default affect)?
6. **Relatório do Dia:** a day uses the rate of its month. Is the day figure useful on its own, or only so that the owner sees "how much to set aside today"?
7. **Rounding:** applied to a total, against the "per sale, never on totals" rule. Per day then summed, or once on the month total? They can differ by a few cents (CS-3: "batem ao centavo").
8. **Negative base** (a day with large refunds, a month with negative saldo): reserve = R$ 0,00, or negative?

### 3.5 Edge cases and conflicts
- **Conflict with §5 rounding rule:** needs an explicit new rule (RN-16) stating the base, the rounding and the cents rule.
- **Conflict with RN-10** if the Saldo changes. Recommend keeping RN-10 and adding lines, so FR-24's Saldo, the past monthly files and the CS-3 comparisons stay valid.
- **Closed months (RN-14):** changing a closed month's rate should require reopening it (the final xlsx is a snapshot, #28). Otherwise the screen and the "Versão final" file disagree.
- **Changing the rate of an open month** after some of its days were closed: the daily files already written show the old reserve. Either re-queue the daily files of the month's closed days and the monthly file, or keep the reserve out of the daily file.
- **Past months (before v0.7.0):** with a default of 3%, the reports of earlier months would suddenly show a reserve the owner never applied. Option: apply the default only from the month of the upgrade on (earlier months: 0% or "—"), or to every month.
- **A month without a `months` row** (most open months): a nullable column with "null = 3%" works only if the default never changes; if it is configurable, the rate must be stored when the month starts or closes.
- **Dashboards:** FR-24 compares Saldo; FR-26 compares gross × expenses. Default: unchanged. The owner said "relatórios", not dashboards.

### 3.6 Impact
| Area | Impact |
|---|---|
| Data / migrations | Additive: `months.investment_rate_ppm` (nullable integer, percent × 10,000 like card fees; null = default) **or** a new `month_settings` table. No data rewrite. |
| Closed days / months | Read-only rate on closed months; files of closed months are not rewritten (unless decided). |
| Reports | FR-19, FR-20, FR-23 gain lines; their tests and the "every line of FR-23 equals its report" invariant must include the new lines. |
| Dashboards | None by default. |
| xlsx (§7.3) | Daily "Resumo do dia" (if the day shows it), monthly "Entradas" and "Resumo": new rows with the rate (as a `rate` cell) and the amount (`cents`). Existing files are not rewritten except the open month's partial file at the next closing. |
| Export queue | A rate change on an open month queues the monthly file (and possibly the month's daily files). |
| Audit (FR-18) | Each rate change: entity `month`, action `update` (new for `month`), `before/after: { investmentRatePpm }` (labels for `Ppm` fields already show %). |
| Tests | Core: RN-16 calculation (base, rounding half-up, negative base, sum of days vs month); report builders; xlsx models. Server: rate per month, lock on closed month, default. Web: edit field, lines. E2E: change the rate and see the three screens agree. |
| Owner docs | `guia-rapido.md` ("Conferir o mês"). |

### 3.7 Proposed spec placement
- New **FR-36 — Reserva para investimentos** (rate per month, edit, lock), referenced from FR-19, FR-20 and FR-23 (edited in place).
- New **RN-16 — Reserva para investimentos** (base, rounding, negative base).
- §6.1 Mês gains `percentual_investimento`. §7.3 daily/monthly rows. Glossary: "Reserva para investimentos".

**Size: M** if it is an informative line on a fixed base; **L** if it changes the Saldo, rewrites files, or is tracked as a real movement.

---

## 4. C3 — Day total per payment method on Fechamento

### 4.1 Restated
- On **Fechamento** (day), show one line **per registered payment method** with the **day's total**, next to the cash check.
- The owner's flow: count the cash (as today) → check each method's total against the machine/bank → if one differs, open **Relatório do Dia** to find the wrong sale → open **Vendas** and fix it → close the day.

### 4.2 Maps to
| Item | Today (v0.6.0) |
|---|---|
| FR-08 | The closing shows only RN-07 terms (cash). |
| FR-19 / RN-05 | Relatório do Dia has the per-method totals in the matrix footer (`methodTotals`: bruto, taxa, líquido). |
| FR-05 | Vendas shows per-tab subtotals per method; no per-method day total across tabs. |
| `GET /api/days/:date/cash-closing` | Returns only the cash terms. `buildDayMatrix` (core) already computes the method totals. |
| Links | Fechamento accepts `?data=`; Relatório do Dia accepts `?data=`; **Vendas does not** read `?data=` today. |

### 4.3 What the system already does
- The numbers exist (Relatório do Dia, matrix footer) and are tested (RN-05, FR-19).
- The flow works today, with one extra navigation: Fechamento → Relatórios › Dia → Vendas (set the date by hand).
- **No code is needed for the numbers themselves**; the change is to show them on Fechamento and link the pages.

### 4.4 Ambiguities
1. **What does the owner compare each line with?** The maquininha apps (PagSeguro, Mercado Pago) report **per machine**, and PIX/Depósito is checked in the bank app. A single "Cartão de débito" line adds both machines together, so it cannot be compared with either app. Show **method × machine** (e.g. "Cartão de crédito · PagSeguro") as well?
2. **Gross or net?** The machine apps show both; the owner's daily Excel uses "valor cheio". Default: gross, with fee and net in smaller columns.
3. **Only display, or also type the amount reported by the machine** and see a difference per method (like "dinheiro contado")? If typed, is it stored with the closing, audited, exported, and does a difference block or warn?
4. **"Cada forma de pagamento cadastrada":** all active methods even at R$ 0,00 (so a missing Boleto sale is noticed), plus inactive methods with sales that day (the FR-19 rule).
5. **Closed day:** show the same lines in the closed summary? (They cannot change once closed, so they can be computed, not stored, §6.3.)

### 4.5 Edge cases and conflicts
- **Refunds** are negative rows: the method total is net of refunds, which may not match the machine's own report if the refund went through on another day. Note it on the screen.
- **Installment credit:** the machine reports the full sale amount on the sale day for most acquirers; matches gross.
- **PIX without a machine** vs PIX through a machine: split by machine shows the difference.
- **Fixing a sale after closing** needs FR-09 (reopen). The flow is meant to happen **before** closing, while the day is open: no conflict with RN-14.
- **CS-4 (≤ 3 min to close):** more lines to check; keep the section compact.
- **Keyboard flow** of the closing (Troco → Contado → Enter) must not change: the new section is read-only and below or beside it.

### 4.6 Impact
| Area | Impact |
|---|---|
| Data / migrations | None (display only). If "conferido" amounts are typed and stored: a new table `day_method_checks` (date, method, machine?, reported cents) → M. |
| Closed days / months | None (computed). |
| Reports | None; reuse `buildDayMatrix` so Fechamento and Relatório do Dia always agree (FR-19 invariant). |
| xlsx (§7.3) | None for display only ("Resumo do dia" already has the per-method totals). If amounts are typed: new rows in "Resumo do dia". |
| Audit | None for display only. |
| Tests | Server: cash-closing response includes the method totals = day report's `methodTotals`. Web: section, links (`/relatorios/dia?data=`, `/vendas?data=`). Vendas `?data=` support. E2E: the owner's flow end to end. |
| Owner docs | `guia-rapido.md` (Fechar o dia: new check step). |

### 4.7 Proposed spec placement
FR-08 edited in place (new item in "o sistema mostra"), plus a criterion for the links; or a new **FR-37 — Conferência por forma de pagamento no fechamento** if typed amounts are wanted.

**Size: S** (display, per method, links). **M** with per-machine lines and typed amounts.

---

## 5. C4 — Subcategories of expense categories

### 5.1 Restated
- An expense category can have **subcategories** (e.g. "Despesas gerais (loja)" › "Limpeza").
- A general expense ("saída diária") can be classified into a subcategory of its category.

### 5.2 Maps to
| Item | Today (v0.6.0) |
|---|---|
| FR-06 | Fields: data, categoria, descrição, valor, meio, pago do caixa. |
| FR-14 | Category list rules (create, rename, deactivate, reorder, delete only if unused, unique name ignoring case and accents). |
| RN-08 / A-08 | Each expense has **exactly one category**; categories are independent. |
| FR-21 | Total per category, Fornecedores group subtotal, total geral, drill-down per category. |
| §6.1 | `CategoriaDespesa` (id, nome, grupo, ordem, ativa); `Despesa.categoria_despesa`. |
| §7.3 | Daily "Saídas" (categoria, descrição, …); monthly "Despesas gerais" (per category, with Fornecedores; "Lançamentos" with every entry). |
| Fixed expenses | Templates have a free-text `subgroup` (Telefonia), not related. |
| Code | `expense_categories`, `expenses.expense_category_id`, `CatalogListManager` (one table per group), `ExpensesPage` (Categoria `NativeSelect`, keyboard flow Valor → Categoria → Meio → Enter), `buildMonthGeneralExpenses`, both spreadsheet builders. |

### 5.3 What the system already does
Nothing equivalent. The workaround today is the "Descrição" field (free text) or creating a separate category (e.g. "Limpeza (loja)"), which breaks the "Despesas gerais (loja)" total the owner wants to keep.

### 5.4 Ambiguities
1. **Optional or required?** When a category has subcategories, must every expense in it choose one, or is "Sem subcategoria" allowed?
2. **Which categories?** Any category, or only the Geral group (not the suppliers)? A supplier with subcategories ("Kalunga › Toner") would overlap with C5.
3. **Depth:** one level only (category › subcategory)? Default yes.
4. **Initial list:** which subcategories does the owner want on day one (Limpeza, …), and under which categories?
5. **Reports:** a subtotal per subcategory under each category in FR-21 (and the monthly file), or only a column in the drill-down?
6. **Fixed expenses:** out of scope? (They have their own groups/subgroups.)

### 5.5 Edge cases and conflicts
- **RN-08 / A-08 still hold:** the subcategory belongs to exactly one category, so an expense still counts once. New rule: the subcategory must belong to the expense's category; Σ subcategories + "Sem subcategoria" = category total.
- **Editing an expense's category** clears (or must re-pick) its subcategory.
- **Moving a subcategory to another category:** would rewrite history of closed months; default **not allowed** (create a new one instead).
- **Deactivating a category:** its subcategories disappear from the form too; reports keep them where used (FR-14 rule).
- **Deleting:** only never-used subcategories (FR-14 rule); a category with subcategories but no expenses: delete both, or block?
- **Names:** unique **within** the category, ignoring case and accents ("Limpeza" can exist under two categories).
- **Existing expenses** (since go-live): no subcategory. Closed months cannot be reclassified without reopening (RN-14). Their reports show "Sem subcategoria".
- **Keyboard flow (NFR-05):** a new field between Categoria and Meio; when the category has no subcategories it must be skipped, so the CS-style speed of the expense form is not lost.
- **Changing a category's group** (Geral ↔ Fornecedores) keeps its subcategories.

### 5.6 Impact
| Area | Impact |
|---|---|
| Data / migrations | New table `expense_subcategories` (id, expense_category_id, name, name_key, sort_order, active; unique (category, name_key)); `expenses.expense_subcategory_id` nullable (ALTER TABLE ADD COLUMN). A trigger or repository check that the subcategory's category = the expense's category. Optional seed migration (only for a list confirmed by the owner). No rewrite of existing rows. |
| Closed days / months | Unchanged totals; old entries "Sem subcategoria". |
| Reports | FR-21 (subtotals and drill-down), FR-19 "Saídas do dia" (show subcategory), Despesas page list. |
| Dashboards | None today. |
| xlsx (§7.3) | Daily "Saídas": subcategory column (or "Categoria › Subcategoria"). Monthly "Despesas gerais": subcategory rows under each category, and a column in "Lançamentos". Files of closed periods are not rewritten. |
| Audit | Subcategory CRUD: new entity `expense_subcategory`; expense create/update snapshot gains `expenseSubcategoryId`; labels in `AUDIT_FIELD_LABELS`. |
| Tests | Core: schemas, RN (subcategory ∈ category), report builder subtotals invariant. Server: CRUD, lock/usage rules, expense with a wrong subcategory → 400. Web: Cadastros screen, expense form keyboard flow. E2E: create subcategory → register expense → see it in the month report. |
| Owner docs | `guia-rapido.md` (Despesas, Cadastros). |

### 5.7 Proposed spec placement
FR-06 (new field), FR-14 (subcategories follow the same list rules), FR-21 (subtotals) edited in place; new **RN-17 — Subcategorias de despesa**; §6.1 new entity `SubcategoriaDespesa`, `Despesa.subcategoria?`; §7.3 rows. Possibly a new **FR-38 — Gerenciar subcategorias de despesa**.

**Size: M–L** (new list + form field + 2 reports + 2 files).

---

## 6. C5 — Supplier categories ("Categorias de fornecedores")

### 6.1 Restated
- A new list in **Cadastros**: "Categorias de fornecedores" (e.g. Toners, Papelaria).
- In the **Fornecedores de materiais** table (Cadastros › Categorias de despesa, group "Fornecedores de materiais"), a new column **"Categoria"** with one of those categories per supplier.
- Reports and dashboards can group the suppliers by that category.

### 6.2 Maps to
| Item | Today (v0.6.0) |
|---|---|
| §3 "Fornecedores de materiais" | "Grupo de categorias de despesa geral, uma por fornecedor (Kalunga, Suzano…)." A supplier **is** an expense category. |
| RN-12 | 7 suppliers: Casa Forte, Nova Supri, Canal Verde, Jandaia, Kalunga, Suzano, Outros fornecedores. |
| FR-14 | List rules; a category's group can be changed. |
| FR-21 | Fornecedores block with its subtotal. |
| Dashboards FR-24–26 | None shows expenses by category or supplier. |
| §6.1 | `CategoriaDespesa.grupo`. |
| Code | `expense_categories.category_group`; `CatalogListManager` renders one table per group; `CatalogPage` (5 Cadastros pages). |

### 6.3 What the system already does
- The "table" the owner means exists: the **Fornecedores de materiais** section of Cadastros › Categorias de despesa.
- The "Fornecedores de materiais" block of FR-21 and of the monthly file already groups suppliers, but with no level in between.
- No supplier classification exists.

### 6.4 Ambiguities
1. **A property of the supplier or of each purchase?** The owner asks for a column on the supplier, so one category per supplier. But a supplier like **Kalunga** sells both toner and papelaria, and **"Outros fornecedores"** is a catch-all: a per-supplier category puts all of a supplier's purchases in one bucket. If he wants "how much did I spend on toner", it is a per-expense attribute (which C4's subcategories could also cover).
2. **Changing a supplier's category** moves its whole history to the new category in every report, including closed months (as renaming does, FR-14). Acceptable?
3. **Required or optional?** Suppliers without a category appear under "Sem categoria".
4. **Dashboards:** none shows expenses today. Grouping "nos dashboards" means a **new dashboard** (e.g. "Quanto gasto com cada tipo de fornecedor?", month ranking with variation, RN-11). In this CR or a later one (spec §9.3 Fase 3)?
5. **"Relatórios, …":** FR-21 grouping inside the Fornecedores block; also a new report? The monthly file?
6. **Initial list and mapping:** which categories, and which category for each of the 7 suppliers?
7. **Name:** "Categoria" is overloaded (aba = categoria de venda; a supplier itself is a categoria de despesa). Label "Categoria do fornecedor" in the column?

### 6.5 Edge cases and conflicts
- **Relation to the sale tabs** (a "Toners" supplier category vs the "Toner" aba): linking them would give a margin per aba, which reopens **Q-11** and **§9.4** ("custo por aba" out of scope) and contradicts **A-08** (independent categories). Keep them unrelated; say so in the spec.
- **Group change:** a supplier moved to Geral loses its supplier category (cleared, audited), or keeps it hidden.
- **A Geral category** can't have a supplier category.
- **Deactivated supplier category:** hidden in the column's options; reports keep it where used (FR-14).
- **Delete:** only if no supplier uses it (FR-14 "never used").
- **Overlap with C4:** if subcategories are allowed on suppliers, two ways of saying "toner" exist. The interview must pick one model for "what was bought" vs "who sold it".

### 6.6 Impact
| Area | Impact |
|---|---|
| Data / migrations | New table `supplier_categories` (id, name, name_key, sort_order, active); `expense_categories.supplier_category_id` nullable (only for group `suppliers`, CHECK or repository rule). Optional seed only for a list confirmed by the owner. |
| Closed days / months | Reports of closed months regroup by the **current** supplier category (no stored copy). The final monthly file of a closed month is not rewritten. |
| Reports | FR-21: inside the Fornecedores block, subtotals per supplier category, then the suppliers. |
| Dashboards | Only if a new dashboard is wanted (+ core, API, chart, tests). |
| xlsx (§7.3) | Monthly "Despesas gerais": subtotal rows per supplier category inside the Fornecedores block. Daily "Saídas": none (or the supplier category column). |
| Audit | New entity `supplier_category`; `expense_category` update snapshot gains `supplierCategoryId`. |
| Tests | List rules (reuse `registerOrderedListRoutes`/`CatalogListManager`, now 5 lists), column, report grouping invariant (Σ supplier categories = Fornecedores subtotal), xlsx. |
| Owner docs | `guia-rapido.md` (Cadastros). |

### 6.7 Proposed spec placement
FR-14 (5th list, column), FR-21 (grouping) edited in place; new **FR-39 — Gerenciar categorias de fornecedores**; new **RN-18** (only suppliers; Σ invariant); RN-12 (initial list, if any); §6.1 `CategoriaFornecedor`, `CategoriaDespesa.categoria_fornecedor?`; §3 glossary; optional **FR-40** dashboard.

**Size: M** (+ **M** for a dashboard).

---

## 7. Cross-cutting impact

### 7.1 Data and migrations
- Every change is **additive** (new tables, nullable columns). No existing migration is edited (CLAUDE.md rule 5); no existing row needs to be rewritten. Seeds only for lists the owner confirms.
- The pre-migration local backup (`<data dir>/backups/`) and the OneDrive DB backup already protect the upgrade.
- **Restore (FR-32):** a v0.6.0 backup restored on v0.7.0 is migrated on open (`openAppDatabase`). A v0.7.0 backup cannot be restored on v0.6.0 (the installer refuses downgrades, #24). State it in the release notes.

### 7.2 Closed days and months
- RN-14 extends to the new values: opening cash of a closed day, investment rate of a closed month, subcategory of an expense in a closed day.
- Final monthly files (#28) and daily files of closed days are **snapshots**; the new rows appear only in files written after the upgrade (the open month's file at its next closing). Rewriting old files is a decision, not a default (§7.1 of spec: files are a human-readable backup).

### 7.3 Exports (§7.3)
- Daily file: opening cash label (C1, only if renamed), reserve row (C2, if per day), subcategory column (C4).
- Monthly file: reserve rows (C2), subcategory rows (C4), supplier-category subtotals (C5).
- Each change updates the layout text of §7.3 and the `spreadsheet-model` tests; numbers stay numbers.

### 7.4 Audit (FR-18)
New entities `expense_subcategory`, `supplier_category`; new actions on `day` (opening cash update) and `month` (rate update) — `AUDIT_ACTIONS` already has `update`. New field labels in `AUDIT_FIELD_LABELS`. FR-18's list ("mudanças em categorias, taxas, maquininhas e configurações") must mention the new ones.

### 7.5 Non-functional
- **NFR-04** (< 2 s): FR-21 with two extra grouping levels on 5 years of data; the grouping is in core over one month, fine.
- **NFR-05 / CS-2 / CS-4:** C1 must not take focus from Valor on Vendas; C4 adds a field to the expense form (skip it when empty); C3 adds reading time to the closing.
- **NFR-11:** every new RN gets tests named after its ID.

### 7.6 Release and upgrade on the shop PC
- Release **0.7.0** (server `version`, tag `v0.7.0`, `release.yml`), installed with the Windows installer as an **update** (#24, keeps `data\`).
- Upgrade steps: close the day first (so the update does not land on an open day with a half-typed opening cash), run the installer, check Início (backup OK, migrations applied), enter the new master data (subcategories, supplier categories, mapping of the 7 suppliers), confirm the investment rate of the current month, walk the owner through the new flows, update `guia-rapido.md`.
- `go-live-checklist.md` is for the first install; CR-001 needs its own short upgrade checklist.

## 8. Implicit requirements (assumed but not written)
- Every new list (subcategories, supplier categories) follows FR-14: rename keeps history, deactivate instead of delete when used, unique names ignoring case and accents, reorder, audit.
- The new values follow RN-14 (locks) and RN-15 (no future dates).
- Reports and files that show the same number must agree to the cent (FR-19, FR-23 invariants extend to the new lines).
- Vendas must accept `?data=` for the C3 link "corrigir vendas deste dia".
- The owner guide and training material follow every UI change (CLAUDE.md).

## 9. Default assumptions (if nobody answers)
1. **C1:** one value per day (`days.opening_cash_cents`), the same on Vendas and Fechamento; the Vendas field follows the page's date; the A-12 suggestion is shown but **saved only when confirmed** (Enter/blur); later closings never overwrite a saved value; audited; label "Troco inicial (saldo inicial do caixa)".
2. **C2:** base = **Líquido** (entradas brutas − taxas) on Relatório do Dia and Mês – Entradas; on Resumo mensal a new line "(−) Reserva para investimentos" computed on the month's líquido, and "Saldo após investimentos"; **RN-10 Saldo unchanged**; month amount = round half-up (rate × month base), the day amount is informative; negative base → R$ 0,00; fixed default 3% stored per month (null = 3%), edited on Resumo mensal; locked on closed months; applies to every month, including those before the upgrade; dashboards unchanged; not recorded as a real movement.
3. **C3:** display only; one line per active method (and inactive with sales), gross, plus a per-machine breakdown for methods with machines; the same numbers as Relatório do Dia; links to Relatório do Dia and Vendas for the same date; shown on closed days too.
4. **C4:** optional subcategory, one level, any category of the Geral group only; unique within its category; cannot move between categories; FR-21 and the monthly file show subtotals per subcategory and "Sem subcategoria"; no seed until the owner gives the list.
5. **C5:** a property of the supplier (as asked), optional ("Sem categoria"); grouping in FR-21 and the monthly file; **no new dashboard** in this CR (moved to §9.3 Fase 3 unless the owner insists); no link to sale tabs.

## 10. Questions for the interview (priority order)
1. C2: the base of the reserve, and whether it changes the Saldo. *(Biggest impact on numbers and on RN-10.)*
2. C2: real movement or only a calculation; where the rate is edited; months before the upgrade.
3. C5 vs C4: supplier category per supplier (Kalunga problem) vs per expense; subcategories on suppliers or not.
4. C5: dashboards now or later; initial list and mapping.
5. C4: required or optional; initial list.
6. C3: per machine; display only vs typed amounts.
7. C1: suggestion vs auto-save; date followed by the Vendas field; name; "dinheiro esperado agora".
8. Release: upgrade window (close the day first) and the order of delivery.
