# Correção de Ads no DreamAI
# Atendimento — envio sem perguntas repetidas
- [x] Consultar pedido da conversa por loja e interpretar períodos relativos já informados.
- [x] Validar 42 testes, incluindo a conversa da imagem com IA real, fins de semana, consulta do pedido por loja e encaminhamento; nenhuma mensagem enviada a comprador real.
# Abertura com sessão salva
- [x] Aguardar sessão antes de mostrar login e abrir o painel sem passar por /auth.
- [x] Testar /, /auth, /dashboard e recarregamento em computador e celular: sessão salva abre painel sem mostrar login; sem sessão mantém login. Cinco testes passaram.
# Acesso externo somente leitura
- [x] Criar cinco visões calculadas, privadas e sem dados de compradores.
- [x] Criar consulta GET protegida, validação e catálogo de colunas.
- [x] Configurar segredo compartilhado e testar acesso, limites e resposta real de ontem.

- [x] Verificar sobreposição entre totais da loja e campanhas nas consultas da IA.
- [x] Corrigir consolidação e orientar análises por produto sem duplicar valores.
- [x] Testar cálculos, isolamento por loja e resposta no chat.

# Otimização do DreamIA
- [x] Enxugar histórico e selecionar memórias relevantes sem trocar o modelo.
- [x] Priorizar consultas consolidadas e preservar o filtro de loja.
- [x] Mostrar consulta em andamento e permitir interromper a resposta.
- [x] Executar testes e verificar pergunta, continuação e interrupção no chat.
# Pós-venda — filtros na aba Contatos
- [x] Filtro "só quem já avaliou a loja" na lista de contatos
- [x] Filtro "só quem comprou mais de 1 vez" na lista de contatos
- [x] Mesmos filtros no público de campanhas (avaliou qualquer nota / recorrente)
- [x] Ordenar contatos por quem fez mais pedidos

# Pós-venda — aba Contatos em tabela
- [x] Lista em tabela com colunas ordenáveis (cliente, loja, pedidos, gasto, ticket, nota, avaliações, datas)
- [x] Ordenação no banco, valendo para todas as páginas
- [x] Coluna Loja em cada contato e botão de mensagem fixo na direita

# Pós-venda — produtos comprados
- [x] Mostrar foto e tooltip na linha inteira com todos os pedidos e seus produtos, separados por loja e variação.
- [x] Verificar o contato real com mais de um produto e o carregamento da tabela.

# Estoque — cadastro e saldo compartilhado
- [x] Encurtar nomes no celular, priorizando SKU quando necessário.
- [x] Permitir entradas em caixas convertidas para unidades.
- [x] Cadastrar um saldo total por produto e vincular todas as variações com seus fatores.
- [x] Testar conversões, agrupamento das variações e a tela no celular.

# Estoque — organização no celular
- [x] Colocar SKU ao lado da foto e recolher a lista de variações.
- [x] Conferir variações abertas sem ultrapassar a largura no celular.

# Estoque — título e controles
- [x] Permitir editar o título ao lado da foto, mantendo nomes compactos no celular.
- [x] Retirar botões de somar e baixar uma unidade e conferir a tela.

# Estoque — saldo destacado e valor
- [x] Exibir Estoque atual com quantidade em laranja e negrito.
- [x] Substituir Sem produto vinculado por Valor do Estoque usando custo de compra do SKU.
- [x] Testar cálculo e conferir dados reais e layout no celular.

# Estoque — balão e vínculo de custos
- [x] Colocar somente o número do saldo em balão laranja com texto preto ao lado do SKU.
- [x] Usar custos de Produtos por SKU sem confundir o código do produto com a quantidade do kit.
- [x] Conferir cálculo real e layout em celular e computador.

# Estoque — resumo compacto
- [x] Trocar o fundo do saldo pela cor do site, mantendo contorno laranja.
- [x] Remover explicação abaixo do título e alinhar os quatro indicadores em uma fileira.
- [x] Conferir a página em celular e computador.

# Estoque — entrada rápida
- [x] Criar botão Entrada abaixo de Novo item, busca por SKU e quantidade com controles.
- [x] Reutilizar movimentação de entrada do saldo compartilhado e validar SKU/quantidade.
- [x] Testar busca, quantidade, bloqueios e janela em celular/computador; 14 testes passaram.
- [ ] Verificar gravação, confirmação e saldo lido após entrada real: teste com conta temporária não autorizado; nenhum estoque real foi alterado.

# Estoque — botões e visual do saldo
- [x] Alinhar Novo item e Entrada lado a lado, trocar as cores entre eles e usar um ícone diferente em cada botão.
- [x] Aplicar ao saldo o mesmo fundo, contorno e formato das caixas de resumo.

# Estoque — título independente e ordenação
- [x] Separar edição de título de SKU, vínculos, quantidades e históricos.
- [x] Remover Só estoque baixo e Movimentar.
- [x] Ordenar saldos do menor para o maior e reordenar após atualizações.
- [x] Manter o saldo laranja e otimizar a entrada por SKU no celular sem mudar o desktop.
- [x] Testar preservação dos dados e conferir a página em 320 px, 390 px e desktop, sem gravar dados reais.

# Estoque — entrada por caixa predefinida
- [x] Manter o saldo de cada item no laranja padrão e preservar a entrada individual.
- [x] Cadastrar e editar caixas com SKUs e quantidades por variação, usando IDs internos fixos.
- [x] Calcular a entrada pelo número de caixas, permitir ajustes e lançar todos os itens atomicamente.
- [x] Testar cálculos, validações, isolamento das funções atuais e layout móvel/desktop sem alterar estoques reais.

# Estoque — simplificação do cadastro
- [x] Trocar o amarelo pelo laranja do site e retirar Entrada por caixa, mantendo criação manual.
- [x] Exigir campos dos novos itens e definir mínimo pela quantidade por caixa, sem alterar dados existentes.
- [x] Testar regras e conferir os formulários (33 testes; navegador autenticado, sem gravar estoques reais).

# Estoque — correção do cadastro manual
- [x] Identificar o campo principal como SKU do Produto e capturar sua referência sem usar a descrição.
- [x] Tornar descrição e URL da imagem opcionais no formulário e na validação de novos registros.
- [x] Testar o cadastro sem os campos opcionais e preservar as regras de saldo e mínimo (35 testes; item temporário salvo e relido pela tela, depois removido).

# Estoque — título entre dispositivos
- [x] Mostrar o mesmo título salvo no computador e celular, sem substituir pelo SKU.
- [x] Atualizar a lista automaticamente em telas abertas e ao retornar à aba.
- [x] Verificar atualização entre duas telas e preservar identidade, saldo e vínculos (33 testes; título temporário salvo e relido nos dois sentidos sem recarregar, SKU/ID/saldo preservados; item de teste removido).

# Estoque — variação com múltiplos saldos
- [x] Permitir a mesma variação em estoques independentes, com fatores próprios e duplicidade bloqueada apenas dentro do item.
- [x] Validar baixas simultâneas, repetição de sincronização e devoluções sem alterar cadastros existentes (teste transacional com reversão, incluindo isolamento por loja).
- [x] Testar produtos individuais e kits e conferir o vínculo salvo na tela atual (38 testes unitários; dois itens temporários vinculados pela tela, venda de 2 kits mostrou 98/78 e cancelamento repetido restaurou 100/80; dados e permissões temporários removidos).

# Estoque — leitura e densidade no celular
- [x] Ampliar os indicadores em duas colunas e compactar os itens com ações na mesma linha.
- [x] Conferir dados reais em 320, 390 e 1151 px, abrir variações, edição e histórico sem alterar registros; itens móveis de 215 para 134 px, sem corte lateral e 38 testes aprovados.

# Estoque — histórico global de vendas
- [x] Abrir pelo ícone no topo e respeitar a loja selecionada.
- [x] Mostrar foto do anúncio, SKU, pedido, quantidade e entrada/saída, incluindo cancelamentos.
- [x] Testar consulta, paginação e leitura no celular e no computador sem alterar estoques (40 testes; 102 vendas reais, filtro de loja com 91 registros, celular 320 px e Dashboard).

# Estoque — histórico restrito e compacto
- [x] Manter o ícone de histórico somente na aba Estoque.
- [x] Reduzir cada movimentação a uma linha simples com os mesmos dados.
- [x] Conferir a densidade no celular e no computador sem alterar registros (22 testes; linhas de 58 px, SKU completo, sem corte lateral em 320 px e sem ícone no Dashboard).

## Chat automático
- [x] Leitura das conversas (motos por anúncio)
- [ ] Respostas para instalação/relé, sequencial, quantidade do kit: aguardando textos do dono
- [x] Texto de regras editável pelo dono

## Agente de atendimento contextual
- [x] Perguntar dados faltantes e continuar a conversa usando fontes cadastradas.
- [x] Aplicar prazo de envio às 13h em dias úteis.
- [x] Testar continuidade, controles e envio sem mensagens para compradores reais: 20 testes, incluindo IA real; regras verificadas no painel autenticado e automação desligada.

## Recomendação no atendimento
- [x] Não pedir anúncio e usar o produto da conversa.
- [x] Sem produto na conversa, recomendar e anexar opção compatível da mesma loja.
- [x] Testar recomendação, envio de produto e isolamento sem mensagens a compradores reais: 30 testes passaram, incluindo seleção com IA real; cartão validado com envio simulado, não enviado a comprador real.

## Estoque exclusivo no iPhone
- [x] Reaproveitar Estoque em /estoque-mobile sem navegação do painel, com login próprio.
- [x] Adicionar instalação pela tela inicial sem modo offline e atualizações privadas em tempo real.
- [x] Testar acesso, telas de 320/390 px, entrada, cadastro e histórico; 53 testes passaram. Item temporário criado/relido e título atualizado em outra tela por aviso privado, depois removido; painel principal preservado. Instalação em iPhone físico não verificada.

## DRE — frete exclusivo de dezembro
- [x] Permitir despesa limitada ao mês, preservando recorrentes e fechamentos.
- [x] Registrar Frete Transportadoras de R$ 732,30 em dezembro/2026 na Dreamice.
- [x] Conferir dados de dezembro, novembro, janeiro e isolamento da go!style: quatro testes SQL passaram.
- [ ] Conferência visual do DRE bloqueada: consulta mensal excedeu o tempo de execução; lançamento confirmado nos dados.
