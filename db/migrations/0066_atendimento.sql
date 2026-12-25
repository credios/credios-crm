-- Atendimento: promessa de contato com hora e pedido de "pare" (2026-12-25).
-- Idempotente. Só acrescenta duas tabelas: não altera nem apaga nenhum dado.
--
-- 1) promessas_contato
-- Quando a Heloísa diz "quem vai falar com você é o Rodrigo, hoje até as 15h",
-- a hora fica gravada aqui. É o que permite lembrar o consultor antes, avisar
-- quando venceu e mostrar o caso no topo da Minha mesa. Enquanto a tabela não
-- existir, o CRM continua funcionando com o texto antigo, sem hora.
--
-- 2) contatos_bloqueados
-- Quem escreveu "pare": a Heloísa e os e-mails automáticos não procuram mais
-- esse telefone. A equipe continua podendo falar com a pessoa.
--
-- Para desfazer: DROP TABLE public.promessas_contato, public.contatos_bloqueados;

CREATE TABLE IF NOT EXISTS public.promessas_contato (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  consultor_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  -- pediu_pessoa, recusou_reuniao, falta_dado, analise_consultor,
  -- assunto_consultor, na_sala, sem_heloisa, falha_tecnica, voltou_a_escrever,
  -- resposta_pendente
  motivo text NOT NULL,
  -- O que o consultor precisa saber, em uma frase.
  assunto text,
  criada_em timestamptz NOT NULL DEFAULT now(),
  prometida_para timestamptz NOT NULL,
  -- O cliente escolheu o horário.
  hora_pedida boolean NOT NULL DEFAULT false,
  -- false = lembrete interno: o cliente não ouviu hora nenhuma.
  dita_ao_cliente boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'cumprida', 'cancelada')),
  encerrada_em timestamptz,
  -- Como foi cumprida ou por que foi cancelada.
  encerrada_por text,
  -- O consultor ligou e o cliente não atendeu: o prazo anda uma vez só.
  adiada_em timestamptz,
  -- Avisos já enviados (cada um sai uma vez).
  lembrete_em timestamptz,
  alerta_em timestamptz,
  escalada_em timestamptz
);--> statement-breakpoint

-- No máximo uma promessa em aberto por cliente.
CREATE UNIQUE INDEX IF NOT EXISTS uq_promessas_contato_aberta
  ON public.promessas_contato (lead_id) WHERE status = 'aberta';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_promessas_contato_prazo
  ON public.promessas_contato (prometida_para) WHERE status = 'aberta';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_promessas_contato_consultor
  ON public.promessas_contato (consultor_id, prometida_para) WHERE status = 'aberta';--> statement-breakpoint

CREATE TABLE IF NOT EXISTS public.contatos_bloqueados (
  -- Últimos 8 dígitos do telefone (mesma régua de public.wa_chave).
  chave text PRIMARY KEY,
  telefone text NOT NULL,
  lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  -- O que a pessoa escreveu.
  mensagem text,
  criado_em timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint

-- Só o servidor do CRM acessa (RLS ligado e nenhuma política = tudo negado).
ALTER TABLE public.promessas_contato ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.promessas_contato FROM PUBLIC, anon, authenticated;--> statement-breakpoint
ALTER TABLE public.contatos_bloqueados ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.contatos_bloqueados FROM PUBLIC, anon, authenticated;--> statement-breakpoint

-- Conferência: duas linhas, com `fechada` = true nas duas.
SELECT
  c.relname AS tabela,
  c.relrowsecurity
    AND NOT has_table_privilege('anon', c.oid, 'SELECT')
    AND NOT has_table_privilege('authenticated', c.oid, 'SELECT') AS fechada
FROM pg_class c
WHERE c.oid IN ('public.promessas_contato'::regclass, 'public.contatos_bloqueados'::regclass)
ORDER BY 1;
