# Conta Demo (Opção A) — dados fictícios e acesso limitado

## Objetivo
Um login de demonstração para o portfólio que enxerga **somente uma loja fictícia**, nunca os dados reais, com limites de uso.

## O que o visitante verá
- Botão "Entrar como demo" na tela de login (sem precisar digitar senha).
- Faixa fixa no topo: "Modo demonstração — dados fictícios".
- Loja fictícia "Loja Demo" com ~90 dias de pedidos, produtos com imagem, custos, Ads, carteira, avaliações, estoque e DRE, para os gráficos ficarem bonitos.

## Regras por aba
| Aba | Demo |
|---|---|
| Dashboard, Pedidos, Produtos, Financeiro, DRE, Estoque, Precificação, Calculadora | Só leitura (botões de salvar/editar desativados) |
| Avaliações, Chat, Pós-venda | Só leitura, envio bloqueado (nada vai para a Shopee) |
| DreamAI | Pode conversar, com limite de **10 mensagens por dia**, modelo mais barato, consultas SQL restritas à Loja Demo |
| Configurações, Notificações, Lojas | **Bloqueadas por completo**: somem do menu e a página mostra "indisponível na demo"; o banco também recusa |

## Segurança (camada principal no banco, não só na tela)
- Novo papel `demo` na tabela de papéis existente.
- Hoje todo acesso depende de "é o dono". Vou criar uma verificação "pode ver esta loja": dono vê todas; demo vê só a Loja Demo.
- Tabelas com loja: políticas de leitura passam a usar essa verificação; escrita continua só para o dono.
- Tabelas globais sensíveis (config, conexão Shopee, push, horários, eventos, memória da IA, custos da IA): demo sem acesso nenhum.
- Funções de relatório (dashboard, DRE, carteira etc.): quando chamadas pela demo, forçam a Loja Demo, ignorando qualquer outro filtro.
- Funções do servidor (enviar chat, responder avaliação, sincronizar, push, disparos): recusam conta demo.
- A Loja Demo fica fora de todos os crons, sincronizações, resumos do WhatsApp e alertas — seus números nunca se misturam aos reais (seus totais continuam só com as lojas reais).
- Cadastro público: mantido como está, mas novas contas continuam sem acesso a nada (já é assim hoje).

## Limite da DreamAI
- Contagem diária por usuário na tabela de uso já existente; ao passar de 10, resposta amigável "limite da demo atingido".
- Custo máximo estimado: centavos por dia.

## Detalhes técnicos
- Migração: papel `demo`, função `pode_ver_loja(loja_id)`, `eh_demo()`, reescrita das policies SELECT das tabelas com `loja_id`, `*_impl` com coerção de `p_loja_id` para a loja demo, exclusão da loja demo (status `demo`) nos loops de cron/sync/resumo e nos totais do dono.
- Dados fictícios inseridos via ferramenta de dados (não migração), loja com `status='demo'`.
- Usuário demo criado no auth com senha gerada; login via server function que devolve sessão (o visitante não precisa saber a senha).
- Frontend: hook `useEhDemo`, esconder itens de menu, desativar ações, banner.
- Teste final: logar como demo e confirmar que nenhuma loja real aparece, que Configurações/Notificações recusam, e que a IA para na 11ª mensagem.
