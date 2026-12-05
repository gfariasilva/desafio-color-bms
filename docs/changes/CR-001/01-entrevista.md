# CR-001 · Interview log (decisions)

> Follows [`00-analise.md`](00-analise.md) (C1–C5 = the five requested changes). Same rules as the original interview ([`../../01-entrevista.md`](../../01-entrevista.md)): one topic per round, at most 3 related questions, a suggested default for each.

Legend: ✅ decided · ❓ OPEN QUESTION (ask the owner) · ⚠️ conflict, to be confirmed · 🔮 future phase

## Round 1: Investment reserve (C2), base and effect on the saldo

**Q1. What is the 3% taken from, and does it reduce the Saldo mensal?** ✅
- **Base = Líquido** (entradas brutas − taxas de maquininha), on all three screens (Relatório do Dia, Mês – Entradas, Resumo mensal).
- **It reduces the Saldo mensal.** RN-10 changes:
  `Saldo mensal = Entrada mensal (bruta) − Taxas do mês − Reserva para investimentos − Total geral de despesas`.
  - Departs from the analysis default (keep RN-10 and add "Saldo após investimentos").
  - Consequences raised in round 2: the FR-24 dashboard (Saldo), the past months' Saldo and the final monthly files of closed months.

**Q2. Real movement or only a calculation?** ✅
- **Only a calculation.** Nothing is recorded as paid or transferred: no new record, no effect on the cash closing (RN-07), not an expense.

**Q3. Months before the upgrade, and where the rate is changed** ✅ / ⚠️
- ✅ **Months before the upgrade also show the reserve**, at the default 3%. Their Saldo mensal therefore changes after the upgrade (follows from Q1).
- ⚠️ **The rate is changed per day**, individually. This conflicts with the owner's document, which says per month: "sendo possível alterar para cada mês (o padrão deve ser sempre 3%)". Follow-up in round 2: who decided it, and how a per-day rate relates to the month.
- Consequence of a per-day rate (if confirmed): the month's reserve is the **sum of the daily reserves** (each day's líquido × that day's rate, rounded per day), not the rate × the month's líquido. This also settles the rounding question of the analysis (§3.4 item 7): the day, Mês – Entradas and Resumo mensal agree to the cent.

## Round 2: Investment reserve (C2), per-day rate and the effects of the new saldo

**Q4. Per day or per month?** ✅ / ⚠️
- The earlier "per day" answer came from a misreading of the owner's document; the requirement is restated as:
  - every day uses a **default rate of 3%**;
  - **each day can override** it;
  - the **default itself is editable** (no longer a fixed 3% in code).
- The month's reserve = **Σ the daily reserves** (each day's líquido × that day's rate, rounded half-up per day), so Relatório do Dia, Mês – Entradas and Resumo mensal agree to the cent (closes analysis §3.4 item 7).
- ⚠️ Still to confirm (round 3): the owner wrote "alterar para cada mês". This model has no per-month rate; whether one is still needed, and which days follow a change of the default.

**Q5. A day with a negative líquido** ✅
- Its reserve is **R$ 0,00** (never negative). Consequence, to state in RN-16: the month's reserve can be slightly more than the rate × the month's líquido when some days are negative.

**Q6. What follows the new saldo** ✅ (analysis default accepted)
- **FR-24** ("Como está este mês comparado ao anterior?"): the Saldo uses the new RN-10 (with the reserve), for both periods and the reference month.
- **FR-26** ("Estou ganhando mais do que gasto?"): unchanged (entradas brutas × despesas; no fees, no reserve).
- **Monthly files:** the upgrade rewrites `Mensal AAAA-MM.xlsx` of **every** month once, closed months included (their "Versão final" keeps its closing date), so every file shows the reserve and the new saldo. A migration queues them, like `0015_queue_monthly_spreadsheets`.
- **Daily files** of past days are **not** rewritten; only files written after the upgrade have the reserve rows.

## Round 3: Investment reserve (C2), default changes and where the rate is edited

**Q7. A per-month rate?** ✅
- **No per-month rate.** To use another rate from some date on, the owner changes the **default**; a single day can still be changed on its own.
- This replaces the owner's "alterar para cada mês" (resolves the ⚠️ of Q3 and Q4). Say so in the spec's version history.

**Q8. Which days follow a change of the default?** ✅ (analysis default accepted)
- **Closing a day stamps the rate in force** (the day's own rate, or the default) on the day. A closed day never changes when the default changes; changing its rate needs FR-09 (reopen the day), like any other value of a closed day (RN-14).
- **Open days** without their own rate follow the **current** default (this includes days with movement left open in earlier months).
- **The upgrade stamps 3%** on every day already closed, so the months before the upgrade show 3% (Q3) and stay that way.
- Technical consequence: `days` gains a nullable rate (percent × 10,000, like `card_fees.rate_ppm`): set on an open day only when the owner overrides the default, always set on a closed day. A reopened day keeps its stamped rate (as it keeps its opening cash, #10); the owner can change it or put it back to the default.

**Q9. Where the rates are edited** ✅ (analysis default accepted)
- **Day rate:** on **Fechamento**, in a "Reserva para investimentos" line of an open day (rate field + amount). Read-only on a closed day. It must not change the closing's keyboard flow (Troco → Contado → Enter, CS-4).
- **Relatório do Dia:** shows the day's rate and reserve, read-only.
- **Default rate:** in **Configurações**, next to the other settings (FR-33), audited like them (`entity: "setting"`).
- **Daily .xlsx** ("Resumo do dia"): new rows with the rate and the reserve.

**C2 closed.** Summary for the spec:
- RN-16 (new): `reserva do dia = arredondar(max(líquido do dia, 0) × taxa do dia ÷ 100; 2)`, half-up; reserve of a period = Σ reserves of its days.
- RN-10 (changed): `Saldo mensal = Entrada mensal (bruta) − Taxas do mês − Reserva para investimentos − Total geral de despesas`.
- FR-19, FR-20, FR-23 (reserve lines), FR-24 (new saldo), FR-08 (rate on Fechamento), FR-33 (default rate) edited; a new FR for the reserve; §6.1 Dia gains the rate; §7.3 daily and monthly rows; migration stamps 3% on closed days and queues every monthly file.

## Round 4: Supplier categories (C5) and subcategories (C4), which model

**Q10. Supplier category: per supplier or per purchase?** ✅ (analysis default accepted)
- **Per supplier**, as the owner asked: a "Categoria" column in the Fornecedores de materiais table (Cadastros › Categorias de despesa), choosing from the new list "Categorias de fornecedores" (new Cadastros page).
- **Optional**: a supplier without one is shown under "Sem categoria".
- Accepted consequences: a supplier with mixed products (Kalunga, "Outros fornecedores") goes in its main category; changing a supplier's category regroups its whole history in the reports, closed months included (as a rename does, FR-14). Final monthly files already written are not rewritten for it.
- Only suppliers (group "Fornecedores de materiais") have a supplier category. Moving a supplier to the Geral group clears it (audited).
- No link between supplier categories and the sale abas (Q-11, A-08 and §9.4 stay as they are).

**Q11. Which categories have subcategories?** ✅ (analysis default accepted)
- **Only the Geral group** (what was bought, e.g. "Despesas gerais (loja) › Limpeza"). Suppliers have no subcategories; they get only the supplier category (who sold it).
- One level only. A subcategory belongs to exactly one category, its name is unique within that category (ignoring case and accents), and it cannot be moved to another category.
- Moving a category with subcategories from Geral to Fornecedores: blocked while it has subcategories (to keep the rule above). To confirm in the spec.

**Q12. A dashboard for supplier categories?** ✅ (analysis default accepted)
- **Now:** suppliers grouped by supplier category, with subtotals, inside the Fornecedores block of Relatório Mês – Despesas gerais (FR-21) and of the monthly .xlsx "Despesas gerais".
- 🔮 **Later (Fase 3, spec §9.3):** a dashboard "Quanto gasto com cada tipo de fornecedor?".

## Round 5: Subcategory details and initial lists (C4, C5)

**Q13. Is the subcategory required?** ✅ (analysis default accepted)
- **Optional.** Expenses without one are shown as "Sem subcategoria" (its own line in the reports).
- In the expense form, the "Subcategoria" field comes after Categoria and is **skipped by the keyboard** when the chosen category has no active subcategories (NFR-05: Valor → Categoria → [Subcategoria] → Meio → Enter).
- Changing an expense's category clears its subcategory.

**Q14. Initial lists** ✅ / ❓
- ✅ The release seeds only **"Limpeza" under "Despesas gerais (loja)"** (the owner's own example), by migration.
- ✅ The **supplier categories** and the category of each of the 7 suppliers are entered with the owner in Cadastros at the **upgrade visit**; nothing is seeded.
- ❓ OPEN (owner, at the upgrade visit): which supplier categories (e.g. Toners, Papelaria), and the category of Casa Forte, Nova Supri, Canal Verde, Jandaia, Kalunga, Suzano and Outros fornecedores.
- ❓ OPEN (owner, at the upgrade visit): other subcategories he wants on day one, and under which categories.

**Q15. Where the subcategory is shown** ✅ (analysis default accepted)
- **Subtotals per subcategory** (plus "Sem subcategoria") under each Geral category in Relatório Mês – Despesas gerais (FR-21) and in the monthly .xlsx "Despesas gerais".
- **A "Subcategoria" column** in: the day's expense list on Despesas, "Saídas do dia" on Relatório do Dia (FR-19), the daily .xlsx "Saídas" and the monthly "Lançamentos".
- Invariant to test: Σ subcategories + "Sem subcategoria" = the category's total (RN-08 unchanged).

## Round 6: Totals per payment method on Fechamento (C3)

**Q16. Per method or per method × machine?** ✅ (analysis default accepted)
- **One line per payment method**: every active method, also at R$ 0,00, plus inactive methods with sales that day (the FR-19 rule).
- Under each method that uses a machine: **one sub-line per machine**, plus "sem maquininha" for sales of that method without one (e.g. PIX straight to the bank).
- So each line can be compared with one machine app (PagSeguro, Mercado Pago) or with the bank app.

**Q17. Display only, or typed amounts?** ✅ (analysis default accepted)
- **Display only.** Nothing is typed, stored, audited or exported; no difference per method. The closing keyboard flow and CS-4 (≤ 3 min) are unchanged.

**Q18. Values, closed days and links** ✅ (analysis default accepted)
- **Gross** as the main value, with fee and net beside it; refunds included (negative rows, RN-05). Computed with the same core function as Relatório do Dia (`buildDayMatrix`), so both screens always agree (FR-19).
- **Closed day:** the same lines in the closed-day summary (computed, never stored, §6.3).
- **Links:** "Ver relatório do dia" (`/relatorios/dia?data=…`) and "Corrigir vendas" (`/vendas?data=…`). **Vendas must accept `?data=`** (new; today only Fechamento and Relatório do Dia do).
- Note to show on the screen: a refund counts on the day it is registered, which may differ from the machine's report.

## Round 7: Opening cash on Vendas (C1)

**Q19. Which day the Vendas field belongs to** ✅ (analysis default accepted)
- The field follows the **date shown on Vendas**; read-only on a closed day (RN-14); a future date is impossible (RN-15).
- It sits at the **top right** of Vendas and never takes the focus from Valor (CS-2 ≤ 10 s per sale).
- Out of scope: a live "dinheiro esperado agora" on Vendas.

**Q20. Suggestion vs automatic save** ✅ (analysis default accepted)
- With nothing saved, the field shows the A-12 suggestion (the counted cash of the last closing), marked **"sugerido do fechamento de dd/mm"**. It is **not** saved until the owner confirms it.
- It is **saved on Enter or when the field is left**, on Vendas and on Fechamento alike (one value per day, `days.opening_cash_cents`). Each change writes an audit row (entity `day`, action `update`); a save that changes nothing writes none.
- A saved value is **never overwritten** by a later closing or reopening of an earlier day. When it differs from the previous closing's counted cash, Fechamento shows a hint (no alert on Início).
- A saved value alone is not movement (A-15): such a day does not need a closing.
- The closing must use the saved value; a stale Fechamento form must not overwrite a newer value typed on Vendas (extend the `cash_changed` check).

**Q21. Name** ✅ (analysis default accepted)
- **"Saldo inicial do caixa"** on every screen, in the owner guide and in the .xlsx files written from now on. The glossary keeps "Troco inicial" as a synonym. Old files are not rewritten.

**Extra (user): display after saving** ✅
- Once saved, the value is **shown as money** on both screens (Vendas and Fechamento), e.g. **R$ 150,00**, not as raw input text; changing it goes back to the input (click, or Enter/F2 on the focused value).
- The format is the system's pt-BR money format, `formatCents()` (**R$ 1.234,56**: dot for thousands, comma for decimals, NFR-05), not "R$ XX.YY" with a decimal point as written in the request.

## Round 8: Release and upgrade

**Q22. One release or several** ✅ (analysis default accepted)
- **Build order**, one backlog item (and PR) per change: **C3** totals per payment method → **C1** opening cash → **C4** subcategories → **C5** supplier categories → **C2** investment reserve.
- **One release, 0.7.0**, installed on the shop PC in **one upgrade visit** (one training session; the supplier lists are entered once).

**Q23. When to upgrade** ✅ (analysis default accepted)
- After the day is **closed**, on a weekday, **not** on the last or the first day of a month (month closing).
- Before running the installer: Início shows the day's backup as written (no "Backup pendente").

**Q24. Checking the new numbers with the owner** ✅ (analysis default accepted)
- At the upgrade visit, on **one closed month** in Resumo mensal: old saldo − reserva = new saldo; each day's reserve = 3% of its líquido (R$ 0,00 on a negative day).
- Recorded in a short CR-001 upgrade checklist under `docs/pilot/` (with the master data of Q14 and the training on the new flows).

## Open questions for the owner (CR-001)

| # | Question | Asked in | Assumption until the answer |
|---|---|---|---|
| ❓ 1 | Which supplier categories (e.g. Toners, Papelaria), and the category of Casa Forte, Nova Supri, Canal Verde, Jandaia, Kalunga, Suzano and Outros fornecedores? | Q14 | None seeded; entered with the owner at the upgrade visit. Suppliers without one: "Sem categoria". |
| ❓ 2 | Other subcategories wanted on day one, and under which categories? | Q14 | Only "Limpeza" under "Despesas gerais (loja)". |
| ❓ 3 | Confirm that a default rate plus a per-day override replaces his "alterar para cada mês". | Q4, Q7 | Default rate (3%) in Configurações + per-day override on Fechamento; no per-month rate. |

**Interview complete.** Result: [spec 1.1](../../spec.md) (§9.6, §12) and the [Release 0.7 (CR-001)](../../backlog.md#11-release-07-cr-001) backlog items #29–#34.
