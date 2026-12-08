ALTER TABLE public.config ADD COLUMN IF NOT EXISTS chat_auto_ativo boolean NOT NULL DEFAULT false;

CREATE TABLE public.chat_auto_assuntos (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  titulo text NOT NULL UNIQUE,
  quando_usar text NOT NULL,
  resposta text NOT NULL,
  ordem integer NOT NULL DEFAULT 0,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_auto_assuntos TO authenticated;
GRANT ALL ON public.chat_auto_assuntos TO service_role;
ALTER TABLE public.chat_auto_assuntos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner read chat_auto_assuntos" ON public.chat_auto_assuntos FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE POLICY "owner insert chat_auto_assuntos" ON public.chat_auto_assuntos FOR INSERT TO authenticated WITH CHECK (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE POLICY "owner update chat_auto_assuntos" ON public.chat_auto_assuntos FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) AND eh_owner()) WITH CHECK (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE POLICY "owner delete chat_auto_assuntos" ON public.chat_auto_assuntos FOR DELETE TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());
CREATE TRIGGER chat_auto_assuntos_updated_at BEFORE UPDATE ON public.chat_auto_assuntos FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.chat_auto_registros (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  loja_id integer NOT NULL,
  conversation_id text NOT NULL,
  mensagem_id text NOT NULL,
  comprador text,
  texto_cliente text,
  decisao text NOT NULL DEFAULT 'pendente',
  assunto_id uuid,
  assunto_titulo text,
  resposta text,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (loja_id, conversation_id, mensagem_id)
);
CREATE INDEX chat_auto_registros_conv ON public.chat_auto_registros (loja_id, conversation_id, created_at DESC);
GRANT SELECT ON public.chat_auto_registros TO authenticated;
GRANT ALL ON public.chat_auto_registros TO service_role;
ALTER TABLE public.chat_auto_registros ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner read chat_auto_registros" ON public.chat_auto_registros FOR SELECT TO authenticated USING (has_role(auth.uid(), 'admin'::app_role) AND eh_owner());

INSERT INTO public.chat_auto_assuntos (titulo, quando_usar, resposta, ordem) VALUES
('Saudação', 'O comprador só cumprimentou (oi, olá, bom dia) e ainda não fez nenhuma pergunta.', 'Olá! Como podemos ajudar?', 1),
('Prazo de envio', 'O comprador pergunta quando o pedido vai ser enviado ou se sai hoje.', 'Olá, tudo bem? Seu pedido será enviado hoje mesmo.', 2),
('Alterar endereço', 'O comprador quer trocar ou corrigir o endereço de entrega de um pedido já feito.', E'Olá! Tudo bem?\n\nSeu pedido já está em preparação para envio, por isso não é mais possível alterar o endereço.\n\nAgora basta aguardar. Se houver dificuldade na entrega, o entregador entrará contato pedindo instruções para o endereço correto. Caso a entrega não seja realizada, a Shopee fará o reembolso do seu dinheiro.', 3),
('Cancelar antes do envio', 'O comprador quer cancelar ou desistir da compra e o pedido ainda NÃO foi postado/enviado.', E'Olá! Tudo bem?\n\nSeu pedido já foi faturado e está em preparação para envio, por isso não é mais possível desistir da compra neste momento.\n\nInfelizmente nós vendedores não conseguimos agir nessa etapa. Se ainda desejar desistir da compra, basta recusar a entrega e a Shopee realizará o reembolso após o retorno do pedido.', 4),
('Cancelar depois do envio', 'O comprador quer cancelar ou desistir da compra e diz que o pedido já foi postado, enviado ou está em transporte.', E'Olá! Tudo bem?\n\nSeu pedido já foi postado e está em transporte, então não é mais possível desistir da compra neste momento.\n\nSe ainda desejar desistir da compra, basta recusar a entrega. Após o retorno do pedido, a Shopee realizará o reembolso.', 5),
('Não recebi o pedido', 'O pedido aparece como entregue, mas o comprador diz que não recebeu.', E'Olá! Tudo bem?\n\nCaso o seu pedido conste como entregue, mas você não o tenha recebido, peço que acesse a página do seu pedido, clique em "Reportar problema" e selecione a opção "Não recebi meu pedido".\n\nDessa forma, a Shopee poderá analisar o ocorrido com prioridade e fornecer um retorno o mais rápido possível sobre a situação da sua entrega.', 6),
('Contato do entregador', 'O comprador pede o telefone ou contato do entregador/transportadora.', 'Olá! Não temos o contato com o entregador. Toda a logística é feita pela Shopee! Caso ele tenha dificuldades na entrega, ele irá entrar em contato com você.', 7),
('Produto com defeito', 'O comprador diz que o produto chegou quebrado, com defeito ou não funciona, sem ter mandado fotos ou vídeos ainda.', 'Olá! Poderia enviar vídeos ou fotos de como o produto está? Assim, podemos te ajudar melhor.', 8),
('Reclamação do produto', 'O comprador reclama que o produto é diferente do que esperava (tamanho, material, característica), sem ser defeito.', E'Olá! Tudo bem?\n\nEntendemos sua frustração e lamentamos o ocorrido.\n\nNo entanto, as informações sobre o produto estão descritas no anúncio, tanto nas imagens quanto na descrição. Pedimos, por gentileza, que verifique se essa informação realmente não está informada no anúncio.\n\nCaso não esteja, você tem todo o direito de reclamar, e ficaremos à disposição para ajudar da melhor forma possível.', 9),
('Devolução ou reembolso', 'O comprador quer devolver o produto ou pedir o dinheiro de volta.', 'Olá! Nesse caso, basta abrir o pedido de devolução/reembolso pela página do pedido na Shopee, ou entrar em contato com o suporte da Shopee. Qualquer dúvida, estamos à disposição.', 10),
('Agradecimento', 'O comprador só agradeceu ou encerrou a conversa (obrigado, valeu, ok).', 'Por nada! Qualquer dúvida, estamos à disposição.', 11);