-- Até aqui, "Responder chats sem resposta" com a IA só rodava quando o dono
-- clicava o botão na tela. O webhook em tempo real da Shopee nunca chegou a
-- disparar sequer uma vez em produção (eventos_log nunca teve um evento de
-- chat), então sem esse job o chat simplesmente não era respondido sozinho —
-- dependia 100% de alguém lembrar de clicar. Mesmo secret/URL já usados pelos
-- outros jobs (shopee-sync-chat etc.), só a rota muda.
select cron.schedule(
  'shopee-responder-chats',
  '*/5 * * * *',
  $$select net.http_get(url := 'https://project--73ef96e5-75af-4341-beba-ebd8e4a66fc1.lovable.app/api/public/shopee/responder-chats?s=juvczosnr426ah73mdktpf951l8yewxg0biq', timeout_milliseconds := 180000)$$
);
