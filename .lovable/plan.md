# DRE com fechamento mensal (meses fechados intocáveis)

## Regra
- Quando um mês termina, a DRE dele fica congelada, separada para cada loja. Nenhuma sincronização ou correção muda os números depois disso.
- Devoluções, reembolsos e cancelamentos que acontecem depois do fechamento entram no mês em que aconteceram (o mês atual), como dedução. Exemplo: venda em agosto e devolução em setembro fazem a devolução aparecer na DRE de setembro.
- As atualizações da base só afetam o mês atual.

## O que muda na tela
- A DRE mostra um cadeado nos meses fechados e a data em que cada um foi fechado.
- Nova linha no mês atual: "Devoluções/cancelamentos de meses anteriores", com o valor da venda, o custo do produto (CMV) e as taxas estornadas.
- O mês fechado continua mostrando exatamente o que mostrava no dia do fechamento.
- O filtro por loja continua funcionando: cada loja tem seu próprio fechamento, e "Todas" soma as lojas.

## Fechamento automático
- Todo dia 1º, às 03:00 (horário de Brasília), o sistema fecha o mês anterior de cada loja. Esse horário dá tempo para o fechamento das 01:00 e as sincronizações terminarem.
- Agosto e os meses anteriores são congelados já na ativação, com os valores de hoje. Setembro fica aberto até 01/10.

## Detalhes técnicos
- Nova tabela `dre_fechamentos (loja_id, mes, linhas jsonb, fechado_em)` com PK `(loja_id, mes)`, RLS de owner e GRANTs. Um trigger bloqueia UPDATE e DELETE.
- Nova tabela `pedidos_status_eventos (loja_id, order_sn, status_de, status_para, ocorrido_em)`, preenchida por um trigger em `pedidos` sempre que o status muda. Assim se sabe quando o cancelamento ou a devolução aconteceu.
- `dre_mensal`: para meses com registro em `dre_fechamentos`, retorna o snapshot. Para o mês aberto, calcula como hoje e soma os eventos de estorno do mês cujo pedido pertence a um mês fechado (receita dos itens, CMV pela view `pedido_itens_custeado` e taxas do escrow).
- A função `dre_fechar_mes(p_mes)` roda via pg_cron (`0 6 1 * *` UTC). Ela é idempotente e não sobrescreve um fechamento que já existe.
- O Dashboard continua em tempo real (ele mostra pedidos, não contabilidade). Só a DRE segue o regime de fechamento.
