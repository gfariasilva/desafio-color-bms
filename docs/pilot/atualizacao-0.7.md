# Atualização para a versão 0.7.0 (CR-001, #34, spec §9.6)

Para o desenvolvedor, na loja, **com o proprietário**. Uma visita só: instalar, cadastrar, conferir um mês e mostrar os novos fluxos. Marque cada passo e anote a data. Os nomes das telas estão como aparecem no sistema.

- O que mudou, para mostrar e entregar ao proprietário: [`novidades-0.7.md`](novidades-0.7.md).
- O instalador (atualização, voltar à versão anterior): [`docs/install/installer.md`](../install/installer.md) §2.
- O guia rápido atualizado (imprima): [`guia-rapido.md`](guia-rapido.md).

Leve num pendrive o `ColorBMS-Setup-0.7.0.exe` (release `v0.7.0` no GitHub, ou o artefato do workflow **Release**). O `npm run pilot:smoke` e o job `installer-windows` do CI passaram nessa versão.

## 1. Antes (versão 0.6.0)

| Feito | Passo | Data / quem |
|---|---|---|
| [ ] | **O dia:** um dia útil que **não** seja o primeiro nem o último do mês (o fechamento do mês fica fora da visita). Data: ____/____/______ | |
| [ ] | **O dia está fechado** (Fechamento mostra "Dia fechado") e **Início** não mostra "Backup pendente". | |
| [ ] | **Avisar o proprietário:** a planilha **Mensal** de **todos** os meses no OneDrive será gravada de novo, com a reserva para investimentos e o novo saldo. O **Saldo mensal** dos meses anteriores vai **diminuir** (A-21). Os meses fechados continuam "Versão final", com a data do fechamento. As planilhas diárias antigas não mudam. Peça que **feche o Excel**. | |
| [ ] | **Anotar os números do dia** (Relatório do dia, Alt+6) para comparar depois: Entrada bruta R$ ________ · Despesas R$ ________ · Sangrias R$ ________ · Dinheiro contado R$ ________ · Diferença R$ ________ | |
| [ ] | **Escolher o mês fechado** que será conferido (o último mês fechado, de preferência) e anotar o **Saldo mensal** de hoje (Relatório › Resumo mensal): Mês ____/______ · Saldo mensal (0.6.0) R$ ________ | |

## 2. Instalar

| Feito | Passo | Data / quem |
|---|---|---|
| [ ] | Rodar `ColorBMS-Setup-0.7.0.exe` no usuário do Windows do proprietário: é uma **atualização**, os dados são mantidos ([`installer.md`](../install/installer.md) §2). Antes de migrar, o sistema grava uma cópia do banco em `data\backups\` (#25). | |
| [ ] | **Migrações aplicadas:** Início abre; em Configurações › Status do sistema a versão é **0.7.0**. Em `data\logs\` não há erro de migração. | |
| [ ] | **Números do dia iguais** aos anotados em 1 (Relatório do dia do mesmo dia). Nenhum dado perdido. | |
| [ ] | **Planilhas mensais regravadas:** em alguns minutos, Início mostra **Tudo em dia** (sem "Backup pendente"). Abra no OneDrive o `Mensal AAAA-MM.xlsx` de um mês antigo: a aba **Resumo** tem a linha **"(−) Reserva para investimentos"** e o novo **Saldo mensal**; se o mês está fechado, **Situação** continua "Versão final: mês fechado em …" com a data original. Se aparecer "Backup pendente": feche a planilha no Excel e clique em **Tentar agora**. | |
| [ ] | **O que as migrações fizeram:** Configurações mostra **Taxa padrão de investimento 3%**; os dias já fechados têm a taxa de 3% (Relatório do dia: "Taxa gravada no fechamento do dia."); em Cadastros › Categorias de despesa, "Despesas gerais (loja)" tem a subcategoria **Limpeza**. | |

**Se algo der errado:** não reabra nem lance nada. Volte à versão anterior como em [`installer.md`](../install/installer.md) §2 ("To go back to the previous version"), restaurando a cópia de `data\backups\` anterior à migração ([`restaurar-backup.md`](restaurar-backup.md)). Um backup da 0.7.0 não pode ser restaurado na 0.6.0.

## 3. Cadastros com o proprietário (Q-12, Q-13, Q-14)

| Feito | Passo | Data / quem |
|---|---|---|
| [ ] | **Q-12, categorias de fornecedores:** criar em **Cadastros › Categorias de fornecedores** as que ele quiser (ex.: Toners, Papelaria). Categorias: ______________________________________ | |
| [ ] | **Q-12, a categoria de cada fornecedor** (Cadastros › Categorias de despesa, lápis na linha do fornecedor, **Categoria de fornecedor**): Casa Forte ________ · Nova Supri ________ · Canal Verde ________ · Jandaia ________ · Kalunga ________ · Suzano ________ · Outros fornecedores ________ | |
| [ ] | **Q-13, outras subcategorias** (Cadastros › Categorias de despesa, botão **Subcategorias** na categoria; só no grupo Geral). Além de "Limpeza": ______________________________________ | |
| [ ] | **Q-14, a taxa de investimento:** o proprietário confirma que a **taxa padrão** (Configurações, vale a partir de quando for alterada) mais a **taxa do dia** (Fechamento) atendem ao pedido de taxa "alterável para cada mês". Resposta: [ ] confirma · [ ] quer taxa por mês → abrir um item no backlog. | |

Anote as respostas também em [`owner-questions.md`](owner-questions.md) (Anotações) e, se mudarem uma premissa, em `docs/spec.md` §10 (decisão do proprietário).

## 4. Conferir um mês fechado (spec §9.6 passo 4)

No mês escolhido em 1, em **Relatório › Resumo mensal** (Alt+6):

| Feito | Conferência | Valores |
|---|---|---|
| [ ] | **Saldo anterior − reserva = novo saldo** | R$ ________ (0.6.0) − R$ ________ (Reserva para investimentos) = R$ ________ (Saldo mensal 0.7.0) |
| [ ] | **Reserva de cada dia = 3% do líquido do dia**, arredondada ao centavo (Relatório do dia, de 2 ou 3 dias do mês) | Dia ____: líquido R$ ______ × 3% = R$ ______ · Dia ____: líquido R$ ______ × 3% = R$ ______ |
| [ ] | **Dia com líquido negativo** (estornos maiores que as vendas), se houver: reserva **R$ 0,00** | Dia ____ |
| [ ] | A planilha `Mensal AAAA-MM.xlsx` desse mês mostra os mesmos valores. | |

Diferença encontrada: ______________________________________________ (se houver, é um bug: anotar em [`resultado-piloto.md`](resultado-piloto.md) e no backlog).

## 5. Mostrar os novos fluxos (≈ 20 min)

Com o [`guia-rapido.md`](guia-rapido.md) impresso. De preferência em **modo de treino** (`data-treino\`, faixa TREINO) ou num dia aberto **sem** gravar nada de verdade.

| Feito | Fluxo | Seção do guia |
|---|---|---|
| [ ] | **Saldo inicial do caixa** em Vendas, de manhã: conferir a sugestão, **Enter** salva, **F2** muda. Amanhã é o primeiro dia com a sugestão: ele confirma uma vez. | Venda |
| [ ] | **Total do dia por forma de pagamento** no Fechamento, conferido com os aplicativos da PagSeguro, do Mercado Pago e do banco; **Ver relatório do dia** e **Corrigir vendas**. | Fechar o dia |
| [ ] | **Taxa do dia** da reserva no Fechamento e **Usar taxa padrão**; a **Taxa padrão de investimento** em Configurações. A reserva é só um cálculo: não sai do caixa. | Fechar o dia, Configurações |
| [ ] | **Subcategoria** ao lançar uma despesa, e as subcategorias no relatório do mês. | Despesa do dia |
| [ ] | **Categorias de fornecedores** em Cadastros e o agrupamento no relatório do mês e na planilha mensal. | Despesa do dia |
| [ ] | O novo **Saldo mensal** (já sem a reserva) no Resumo mensal e nos Dashboards. | Conferir o mês |

Entregue o guia rápido impresso e as [`novidades-0.7.md`](novidades-0.7.md).

## 6. Resultado

| Item | Resultado |
|---|---|
| Data da visita | |
| Versão instalada (Configurações › Status do sistema) | 0.7.0 |
| Dados do dia iguais antes e depois | [ ] sim · [ ] não: ______ |
| Todas as planilhas mensais regravadas, Início em "Tudo em dia" | [ ] sim · [ ] não: ______ |
| Q-12 e Q-13 cadastradas; Q-14 confirmada (ou item aberto no backlog) | |
| Mês conferido (seção 4) | ____/______: [ ] confere · [ ] diferença: ______ |
| Novos fluxos mostrados; guia rápido entregue | [ ] sim |
| Problemas e pedidos do proprietário | |
