# Sistema Color 0.7.0: o que mudou

As mudanças que o senhor pediu (CR-001), todas juntas nesta versão. Os dados de antes continuam no sistema. O passo a passo de cada tela está no [guia rápido](guia-rapido.md).

## O mais importante: o Saldo mensal mudou, também nos meses anteriores

- Cada dia agora separa uma **reserva para investimentos**: **3% do líquido do dia** (vendas − taxas de maquininha). Num dia com líquido negativo, a reserva é R$ 0,00.
- O **Saldo mensal** passa a descontar essa reserva: entrada mensal − taxas − **reserva** − despesas gerais − despesas fixas pagas.
- Isso vale também para os **meses anteriores** a esta versão: todos os dias já fechados ficaram com a taxa de 3%. Por isso o Saldo mensal de outubro, novembro etc. **ficou menor** do que o senhor viu antes, exatamente pelo valor da reserva do mês. Os Dashboards também mudam.
- A reserva é **só um cálculo**: nada sai do caixa e o dinheiro contado no fechamento não muda.
- A **planilha mensal** (`Mensal AAAA-MM.xlsx`) de **todos** os meses foi gravada de novo no OneDrive, com a linha "(−) Reserva para investimentos" e o novo saldo. Os meses fechados continuam "Versão final", com a data do fechamento. As planilhas **diárias** antigas não mudaram.

## Novidades em cada tela

| Onde | O que mudou |
|---|---|
| **Vendas** (canto superior direito) | **Saldo inicial do caixa** (antes "Troco inicial"): o dinheiro na gaveta ao abrir a loja. Vem sugerido com o dinheiro contado no último fechamento; confira e tecle **Enter** para salvar. Depois aparece em reais; **F2** muda. O mesmo valor aparece no Fechamento. |
| **Fechamento** | **Total do dia por forma de pagamento** (e por maquininha), para conferir com os aplicativos da PagSeguro, do Mercado Pago e do banco. Se uma não bater: **Ver relatório do dia** e **Corrigir vendas**. |
| **Fechamento** | **Reserva para investimentos**: a **Taxa do dia** vem com a taxa padrão (3%). Para outro valor só naquele dia, digite e tecle **Enter**; **Usar taxa padrão** volta. Ao fechar, a taxa fica gravada no dia. |
| **Configurações** | **Taxa padrão de investimento**: vale para os dias abertos a partir de quando for alterada. Os dias já fechados não mudam. |
| **Despesas** | **Subcategoria** (opcional) logo depois da Categoria, quando ela tem subcategorias. Já vem **Limpeza** em "Despesas gerais (loja)". |
| **Cadastros** | **Subcategorias** (botão na linha da categoria, grupo Geral) e **Categorias de fornecedores** (ex.: Toners, Papelaria), com a categoria de cada fornecedor. |
| **Relatórios e planilha mensal** | As despesas mostram as **subcategorias**; os fornecedores aparecem **agrupados por categoria** ("Sem categoria" para os que não têm). O relatório do dia e o do mês mostram a **reserva**. |

Dúvidas: fale com o desenvolvedor.
