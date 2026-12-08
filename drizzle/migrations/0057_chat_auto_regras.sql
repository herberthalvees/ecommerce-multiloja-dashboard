ALTER TABLE public.config ADD COLUMN IF NOT EXISTS chat_auto_regras text NOT NULL DEFAULT 'Padrão das respostas:
- Responda só com os textos cadastrados nos Assuntos ou na lista de Compatibilidade com motos. Nunca invente.
- Pergunta se o produto serve numa moto: procure na Compatibilidade com motos do anúncio que o comprador abriu. Só responda se for a mesma marca, modelo, cilindrada e ano.
- Se o comprador não disse qual é a moto, não responda: vá para atendimento humano.
- Dúvida sobre instalação, medidas ou detalhes técnicos: use o assunto cadastrado para isso; se não existir, atendimento humano.
- Na dúvida, sempre atendimento humano.';