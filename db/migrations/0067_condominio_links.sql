-- Link de simulação do condomínio (2026-12-28).
-- Idempotente. Só acrescenta uma tabela: não altera nem apaga nenhum dado.
-- APLICAR ANTES do deploy (a ficha do condomínio e /condominio/[token] leem daqui).
--
-- A equipe gera o link na ficha e define a taxa de cada prazo; o síndico abre,
-- escolhe valor, carência e prazo, e leva o PDF para o conselho. Um link por
-- condomínio: mudar as taxas mantém o endereço e renova os 60 dias.
--
-- O token fica em claro (diferente do portal de documentos, que guarda só o
-- hash) porque a equipe precisa copiar o MESMO endereço de novo, e a página não
-- mostra dado pessoal nem recebe arquivo: só o nome do condomínio, as taxas e a
-- lista de documentos.
--
-- Para desfazer: DROP TABLE public.condominio_links;

CREATE TABLE IF NOT EXISTS public.condominio_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL UNIQUE REFERENCES public.leads(id) ON DELETE CASCADE,
  -- 128 bits aleatórios, em base64url.
  token text NOT NULL UNIQUE,
  -- {"prazos": [{"meses": 6, "taxaAm": 2.8}, …]}
  condicoes jsonb NOT NULL,
  -- Valor com que a simulação abre.
  valor_inicial_centavos bigint,
  gerada_em date NOT NULL,
  valida_ate date NOT NULL,
  criado_por uuid REFERENCES public.users(id) ON DELETE SET NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  revogado_em timestamptz,
  acessos integer NOT NULL DEFAULT 0,
  ultimo_acesso_em timestamptz
);--> statement-breakpoint

-- Só o servidor do CRM acessa (RLS ligado e nenhuma política = tudo negado).
ALTER TABLE public.condominio_links ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.condominio_links FROM PUBLIC, anon, authenticated;--> statement-breakpoint

-- Conferência: uma linha, com `fechada` = true.
SELECT
  c.relname AS tabela,
  c.relrowsecurity
    AND NOT has_table_privilege('anon', c.oid, 'SELECT')
    AND NOT has_table_privilege('authenticated', c.oid, 'SELECT') AS fechada
FROM pg_class c
WHERE c.oid = 'public.condominio_links'::regclass;
