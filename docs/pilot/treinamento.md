# Training session and stopwatch (#27; CS-2, CS-4)

The agenda covers version 0.7.0 (CR-001). For the owner who already uses 0.6.0, the short session on only the new flows is in [`atualizacao-0.7.md`](atualizacao-0.7.md) §5.

For the developer. One session of about **1 hour** at the shop, on **trial data** (TREINO badge in the header), in the last week before the go-live. Bring a printed [`guia-rapido.md`](guia-rapido.md) and a stopwatch (phone). What the owner hears is in pt-BR below.

## Before the session

- [ ] The latest version is installed and the system is in **trial mode** (`data-treino\`).
- [ ] The trial database has the **real** tabs, methods, machines and fees (or close to them), so the training looks like the real days.
- [ ] Take some real sales from a recent day of the owner's Excel to type in (paper or printout).

## Agenda (≈ 60 min)

| Min | Topic | Owner does |
|---|---|---|
| 0–5 | Opening the system: desktop shortcut, Início, Alt+number, Enter/Tab/Esc. | Opens it from the shortcut. |
| 5–20 | **Saldo inicial do caixa** (guide "Venda", FR-35): in the morning, on Vendas (top right), confirm the suggestion or type the amount → Enter; F2 changes it. Then the **sale**: value → tab (digit or letters) → method → machine/installments → Enter. Split payment = two sales. Edit/delete today's sale. | Saves the saldo inicial once, then types 10–15 sales from his Excel. |
| 20–25 | **Refund** of a sale from another day. | One refund. |
| 25–35 | **Expense** with and without "Pago com dinheiro do caixa", one with a **subcategory** (e.g. Limpeza, FR-38); **sangria**; a **fixed bill** paid from the till. Where subcategories and **supplier categories** are managed (Cadastros, FR-38/FR-39). | One of each. |
| 35–45 | **Close the day**: the saved saldo inicial (F2 to change it), the **total per payment method** checked against the machine and bank apps (FR-37; Ver relatório do dia, Corrigir vendas), the **Taxa do dia** of the investment reserve (FR-36; Usar taxa padrão; the default in Configurações), count, difference and note, then **reopen** with a reason and close again. Day report (rate and reserve). | Closes and reopens. |
| 45–55 | **Stopwatch**: CS-2 (10 sales) and CS-4 (closing), below. | |
| 55–60 | What to do if something goes wrong (guide); how the parallel period works ([`conferencia.md`](conferencia.md)); questions. | |

## CS-2: a sale in ≤ 10 s (average of 10)

- Use 10 real sales from his Excel, mixed like a normal day (cash, debit, credit with installments, PIX). Read each one out loud (value, tab, method).
- **Start** when you finish reading the sale; **stop** when the "Venda de R$ … registrada." message appears.
- Do it **after** the training part, not as the first try. If the average is over 10 s, note which step is slow (finding the tab? the machine?) and repeat once at the next visit.

| # | Sale (value · tab · method) | Seconds |
|---|---|---|
| 1 | | |
| 2 | | |
| 3 | | |
| 4 | | |
| 5 | | |
| 6 | | |
| 7 | | |
| 8 | | |
| 9 | | |
| 10 | | |
| | **Average** (target ≤ 10 s) | |

## CS-4: closing the day in ≤ 3 min

- The trial day has its sales, expenses and at least one sangria.
- **Start** when the owner opens Fechamento (Alt+5) with the cash already in front of him; **stop** when the day shows "Dia fechado". Counting the notes and coins is part of it.

| Date | Minutes:seconds | Notes (target ≤ 3 min) |
|---|---|---|
| | | |

Repeat CS-4 once on a **real** day during the parallel period (it is the real routine), and record both in [`resultado-piloto.md`](resultado-piloto.md).

## After the session

- [ ] Results copied to [`resultado-piloto.md`](resultado-piloto.md) (CS-2, CS-4).
- [ ] Usability problems noted as backlog items (or in the visit log).
- [ ] The owner keeps using trial mode until the go-live, if he wants to practice.
