# Sistema Color: guia rápido

> Imprima e deixe ao lado do computador. Abra o sistema pelo atalho **Sistema Color** na área de trabalho.
> **Alt + número** abre cada tela: **Alt+1** Início · **Alt+2** Vendas · **Alt+3** Despesas · **Alt+4** Despesas fixas · **Alt+5** Fechamento · **Alt+6** Relatórios · **Alt+7** Dashboards.
> Em todos os formulários: **Enter salva**, **Tab** passa para o próximo campo e **Esc** cancela.

## Início (Alt+1): o que precisa de atenção

Ao abrir o sistema, veja o quadro **Alertas**. Cada alerta tem um link que resolve:

- **Dia não fechado** → **Fechar** abre o fechamento daquele dia.
- **Conta vencida** / **Conta a vencer** (vence hoje ou nos próximos 3 dias) → **Pagar** abre o pagamento da conta, já com o valor previsto.
- **Diferença de caixa** no último fechamento → **Ver fechamento** mostra o dia. O alerta some quando um dia mais recente fecha sem diferença.
- **Backup pendente** → veja "Se algo der errado", abaixo.

Sem nada pendente, aparece **Tudo em dia**. Os **Atalhos** abaixo levam a **Registrar venda**, **Registrar despesa** e **Fechar o dia**. A antecedência das contas a vencer e o limite da diferença de caixa mudam em **Configurações**.

## Venda (Alt+2)

**De manhã, uma vez:** no canto superior direito, **Saldo inicial do caixa** é o dinheiro que já está na gaveta ao abrir a loja. Vem sugerido com o dinheiro contado no último fechamento ("sugerido do fechamento de dd/mm"), mas **ainda não está salvo**. Confira, digite o valor certo se for outro e tecle **Enter**: ele fica salvo e aparece como **R$ 150,00**. Para mudar, clique no valor (ou tecle **F2**). O mesmo valor aparece no Fechamento. Para chegar no campo pelo teclado: **Shift+Tab** a partir do Valor, passando pela Data.

1. Digite o **valor** (ex.: `25,50`).
2. **Tab** → **Aba**: tecle o **número** que aparece ao lado (1–9) ou as primeiras letras do nome.
3. **Tab** → **Forma de pagamento**: número ou letras.
4. Cartão: **Tab** → **Maquininha** e, no crédito parcelado, **Parcelas**.
5. **Enter** salva. O cursor volta para o valor, pronto para a próxima venda.

- Pagamento dividido (parte em dinheiro, parte no cartão) = **duas vendas**.
- Errou uma venda **de hoje**? Use **Editar** ou **Excluir** na lista abaixo do formulário.
- "Sem taxa cadastrada para esta combinação": avise o desenvolvedor (a taxa da maquininha não foi cadastrada).

## Estorno (cancelamento de venda de outro dia)

1. Em Vendas, mude a **Data** para o dia da venda original e clique em **Estornar** na venda.
2. Digite o **valor do estorno** (pode ser parcial) e o **motivo** (ex.: produto com defeito). **Enter**.

O estorno entra no dia de **hoje**, com valor negativo. **Depois, volte a Data para hoje** antes da próxima venda.

## Despesa do dia (Alt+3)

1. **Valor** → **Categoria** → **Meio de pagamento** → **Descrição** (opcional) → **Enter**.
2. Pagou com o **dinheiro da gaveta**? Deixe marcado **"Pago com dinheiro do caixa"** (só vale com Dinheiro).
3. **Subcategoria** (opcional): aparece logo depois da Categoria quando ela tem subcategorias (ex.: **Limpeza** em "Despesas gerais (loja)"). Se não quiser detalhar, deixe "Sem subcategoria". O total da categoria não muda; o relatório do mês mostra quanto foi para cada subcategoria.
4. Para criar, renomear ou desativar subcategorias: **Cadastros › Categorias de despesa**, botão **Subcategorias** na linha da categoria (só no grupo Geral).
5. **Categorias de fornecedores** (ex.: Toners, Papelaria): crie em **Cadastros › Categorias de fornecedores**. Para escolher a de cada fornecedor: **Cadastros › Categorias de despesa**, lápis na linha do fornecedor, campo **Categoria de fornecedor**, **Enter**. O relatório do mês e a planilha mensal agrupam os fornecedores por essa categoria (e "Sem categoria"); trocar a categoria reagrupa também os meses anteriores, sem mudar nenhum total.

## Sangria (Alt+3, mais abaixo)

Dinheiro **retirado** da gaveta que **não é despesa** (ex.: levar para o banco ou para casa).
**Valor da sangria** → **Observação** (ex.: "depósito no banco") → **Enter**.

## Conta fixa (Luz, Água, aluguel, parcela de empréstimo…) (Alt+4)

1. **Contas do mês** → **Pagar** na conta.
2. Confira a **data** e o **valor pago** → **Meio de pagamento** → **Enter**.
3. Pagou com o dinheiro da gaveta? Escolha **Dinheiro** e deixe marcado **"Pago com dinheiro do caixa"**.

**Não** registre conta fixa como sangria: ela já tem o lugar certo aqui.

## Fechar o dia (Alt+5)

1. Conte o dinheiro da gaveta.
2. **Saldo inicial do caixa**: é o valor salvo em Vendas de manhã. Se não foi salvo, vem sugerido com o dinheiro contado no último fechamento; confira (tecle **Enter** para salvar, ou siga com **Tab**: o fechamento grava o valor). Para mudar um valor salvo, tecle **F2**. (No **primeiro dia** de uso, digite à mão.) Se aparecer o aviso **"Diferente do dinheiro contado no fechamento de …"**, confira: o valor salvo não bate com a última contagem (por exemplo, um dia anterior foi reaberto e fechado de novo).
3. Ao lado, em **Total do dia por forma de pagamento**, confira cada forma (e cada maquininha) com o aplicativo da PagSeguro, do Mercado Pago ou do banco. Se uma não bater, clique em **Ver relatório do dia** para achar a venda errada e em **Corrigir vendas** para corrigi-la (abre Vendas no mesmo dia). Um estorno conta no dia em que foi registrado, então pode não aparecer no mesmo dia no aplicativo da maquininha. Num dia já fechado, o botão vira **Ver vendas**: para corrigir, reabra o dia primeiro.
4. Abaixo, em **Reserva para investimentos**, confira a **Taxa do dia** (vem com a taxa padrão, 3%). Para usar outra taxa só neste dia, digite (ex.: `5` ou `3,5`) e tecle **Enter**; **Usar taxa padrão** volta à taxa de Configurações. A reserva é só um cálculo: não sai do caixa. Ao fechar, a taxa fica gravada no dia; para mudá-la depois, reabra o dia.
5. Digite o **Dinheiro contado** → **Enter**.
6. Se aparecer **diferença**: confira a contagem. Se estiver certa, escreva uma **observação** (ex.: "troco dado a mais") e tecle **Enter** de novo ("Fechar mesmo assim").

Depois de fechado, o dia não aceita mudanças. O sistema faz sozinho o **backup no OneDrive** e grava a planilha do dia em `<pasta do OneDrive>\AAAA\MM - Mês\Diária AAAA-MM-DD.xlsx` (ex.: `2026\11 - Novembro\Diária 2026-11-18.xlsx`). Se reabrir e fechar o dia de novo, a planilha é substituída pela versão corrigida. Na mesma pasta fica a **planilha do mês**, `Mensal AAAA-MM.xlsx` (ex.: `Mensal 2026-11.xlsx`), atualizada a cada dia fechado. As planilhas são só para consulta: o que for mudado nelas não volta para o sistema.

## Configurações (Alt+9)

- **Pasta do OneDrive**: onde ficam os backups. Mudou a pasta? Digite o caminho, clique em **Testar** (deve aparecer "Pasta OK") e tecle **Enter** para salvar.
- **Limite da diferença de caixa** e **antecedência das contas a vencer**: os avisos da tela inicial.
- **Taxa padrão de investimento**: a parte do líquido de cada dia separada para investimentos (3% no início). Vale para os dias abertos sem taxa própria; os dias já fechados ficam com a taxa com que foram fechados.

## Reabrir um dia (Alt+5)

Para corrigir um dia já fechado: escolha a **Data** → **Reabrir dia** → escreva o **motivo** → **Enter**. Corrija e **feche o dia de novo**.

## Conferir o dia (Alt+6 → Relatório do dia)

Totais por aba e por forma de pagamento, despesas, sangrias, o fechamento e a **reserva para investimentos** do dia (a taxa e o valor). Durante as **2 primeiras semanas**, compare com a planilha do Excel e anote na folha de conferência.

## Conferir o mês (Alt+6 → Resumo mensal)

Escolha o **Mês**. O resumo mostra a entrada mensal, as taxas, a **reserva para investimentos** (a soma das reservas dos dias), as despesas gerais e fixas e o **saldo mensal**, que já desconta a reserva (também nos meses anteriores à versão 0.7.0: os dias já fechados ficaram com 3%). Clique numa linha para ver o relatório dela. Em **Mês – Despesas fixas**, cada conta aparece com o valor pago e a data. Uma conta conta no mês em que foi **paga**: a Luz de outubro paga em novembro aparece em novembro com "ref. 10/2026". As sangrias e as contas pendentes não entram no saldo.

A planilha `Mensal AAAA-MM.xlsx` tem as mesmas contas, em 4 abas: **Entradas**, **Despesas gerais**, **Despesas fixas** e **Resumo**. Na aba Resumo, a linha **Situação** diz se ela é a **versão parcial** (mês aberto: muda a cada dia fechado) ou a **versão final** (gravada quando o mês é fechado em Fechamento › Fechamento do mês). A versão parcial também soma os dias do mês ainda abertos (ex.: as vendas de hoje), então pode mudar até esses dias serem fechados. Se o mês for reaberto, a planilha volta a ser a versão parcial; ao fechar o mês de novo, a versão final é substituída. A versão final mostra as contas como estavam no fechamento: uma conta do mês paga depois continua "Pendente" nela (veja o relatório do mês no sistema).

## Comparar com o mês anterior (Alt+7 → Dashboards)

A tabela compara **este mês até hoje** com **os mesmos dias do mês anterior**: no dia 18/11, compara 01–18/11 com 01–18/10. Ela mostra a entrada mensal, as taxas, o total de despesas e o saldo, cada um com a **variação** (ex.: **+8,7%** = 8,7% a mais que no mês anterior). A última coluna traz o mês anterior **completo**, só como referência. **"—"** na variação quer dizer que o mês anterior não teve valor nesses dias; no primeiro mês de uso, aparece "sem dados do mês anterior". O gráfico abaixo da tabela mostra os mesmos números em barras.

## Quais abas vendem mais? (Dashboards, abaixo da comparação)

As abas aparecem da que **mais faturou** para a que menos faturou (entrada bruta, já com os estornos descontados; não é lucro). Para cada aba: o valor, a **% do total** do mês e a **variação** em relação ao mês anterior. No mês atual, compara os mesmos dias (01–18/11 com 01–18/10); num mês passado, compara o mês inteiro com o mês anterior inteiro. Para ver outro mês, troque o campo **Mês**. **"—"** na variação quer dizer que a aba não vendeu nada no período anterior.

## Estou ganhando mais do que gasto? (Dashboards, no fim da página)

O gráfico mostra, **dia a dia**, as entradas (azul) e as despesas (laranja: gerais + fixas pagas, pela data de pagamento). Em **Período**, escolha **Últimos 7 dias** ou **Últimos 30 dias**. Os quadros mostram o total de entradas, o total de despesas e a **diferença**; se a diferença ficar negativa, aparece em vermelho "Gastou mais do que entrou". Dias sem movimento aparecem como zero. Clique em **Ver os valores por dia** para ver os números de cada dia. As taxas de maquininha e as sangrias não entram aqui.

## Se algo der errado

- **A tela não abre ou mostra erro de conexão:** espere 1 minuto e recarregue (**F5**). Se continuar, abra o **Menu Iniciar › Sistema Color › Iniciar o Sistema Color** (ou a pasta `%LOCALAPPDATA%\ColorBMS`: tecle **Win + R**, cole o caminho, tecle Enter e dê dois cliques em **`iniciar.cmd`**).
- **Início mostra "Backup pendente: … não foi gravado(a)"** (uma planilha ou o **backup do banco**): se a planilha citada (do dia ou do mês) estiver aberta no Excel, **feche-a** e clique em **Tentar agora** (o sistema também tenta sozinho a cada 5 minutos). Se o aviso falar da **pasta**, clique em **Verificar a pasta** e confira a pasta do OneDrive em Configurações.
- **Perdeu lançamentos ou o PC trocou?** Em **Configurações › Backup e restauração**, escolha um backup e clique em **Restaurar** (pede um motivo; o sistema reinicia sozinho). Passo a passo: [`restaurar-backup.md`](restaurar-backup.md). Na dúvida, avise o desenvolvedor antes.
- **Início mostra "Problema no PC" ou "Atenção no PC"** (por exemplo, relógio ou fuso horário errado): anote ou tire uma foto e avise o desenvolvedor. Os detalhes ficam em **Configurações › Status do sistema**.
- **Lançou algo errado e não sabe corrigir:** anote o dia, o valor e o que aconteceu, e avise. Tudo o que é alterado fica registrado na Auditoria; nada se perde.
- **Nunca** apague nem mova arquivos das pastas `ColorBMS` ou `_backup-sistema`.

Desenvolvedor: ______________________ · Telefone/WhatsApp: ______________________
