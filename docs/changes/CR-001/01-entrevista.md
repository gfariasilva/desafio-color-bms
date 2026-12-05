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
