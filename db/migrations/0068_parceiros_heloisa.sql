-- Parceiros atendidos pela Heloísa e portal revisado (2026-12-28).
-- Repetir logo em seguida não muda nada. APLICAR UMA VEZ, ANTES do deploy (o
-- código lê as colunas novas): depois, preencheria de novo um percentual ou um
-- contato de relacionamento que o admin tenha deixado vazio.
--
-- O que muda em dado que já existe (só três pontos):
--  1. Comissão contratada gravada no cadastro de quem já assinou e está sem
--     percentual. A tabela padrão muda (imóvel 1,5% até R$ 1 milhão e 2% acima;
--     condomínio 3,5%); quem assinou mantém o que assinou.
--  2. Juros do simulador do parceiro iguais aos do link do síndico (2,80% a
--     2,35%), só se ninguém editou os 2,5% de fábrica.
--  3. O estágio "encerrado" passa a ser aceito (a tela já oferecia).
--
-- Para desfazer: as colunas e tabelas novas podem ficar; para voltar os juros,
-- Configurações → Simulação de condomínio.

-- ── 1. Contrato: regra de comissão por faixa e de onde veio a emissão ───────
ALTER TABLE public.parceiro_contratos ADD COLUMN IF NOT EXISTS comissoes_regras jsonb;--> statement-breakpoint
ALTER TABLE public.parceiro_contratos ADD COLUMN IF NOT EXISTS origem text;--> statement-breakpoint
ALTER TABLE public.parceiro_contratos DROP CONSTRAINT IF EXISTS chk_parceiro_contratos_origem;--> statement-breakpoint
ALTER TABLE public.parceiro_contratos ADD CONSTRAINT chk_parceiro_contratos_origem
  CHECK (origem IS NULL OR origem IN ('equipe', 'portal', 'autocadastro', 'heloisa'));--> statement-breakpoint

-- ── 2. Parceiro: estágio encerrado, atividade do CNPJ, boas-vindas ──────────
ALTER TABLE public.parceiros DROP CONSTRAINT IF EXISTS parceiros_status_check;--> statement-breakpoint
ALTER TABLE public.parceiros ADD CONSTRAINT parceiros_status_check
  CHECK (status IN ('novo', 'em_contato', 'reuniao', 'proposta_enviada', 'convidado_portal', 'ativo', 'perdido', 'encerrado'));--> statement-breakpoint
-- O CNPJ já tem a atividade de intermediação? Declaração do parceiro.
ALTER TABLE public.parceiros ADD COLUMN IF NOT EXISTS atividade_intermediacao text;--> statement-breakpoint
ALTER TABLE public.parceiros DROP CONSTRAINT IF EXISTS parceiros_atividade_intermediacao_check;--> statement-breakpoint
ALTER TABLE public.parceiros ADD CONSTRAINT parceiros_atividade_intermediacao_check
  CHECK (atividade_intermediacao IS NULL OR atividade_intermediacao IN ('sim', 'nao', 'nao_sei'));--> statement-breakpoint
ALTER TABLE public.parceiros ADD COLUMN IF NOT EXISTS boas_vindas_em timestamptz;--> statement-breakpoint

-- Quem assinou mantém o percentual contratado, só no produto que assinou. Da v7
-- em diante a regra mora no contrato: vazio no cadastro é a tabela.
UPDATE public.parceiros p
SET comissao_padrao_bps = c.bps, updated_at = now()
FROM (
  SELECT DISTINCT ON (parceiro_id) parceiro_id, (comissoes_bps ->> 'CGI')::int AS bps
  FROM public.parceiro_contratos
  WHERE status IN ('assinado_parceiro', 'concluido')
    AND versao_modelo < 7
    AND jsonb_typeof(comissoes_bps -> 'CGI') = 'number'
  ORDER BY parceiro_id, assinado_em DESC NULLS LAST, created_at DESC
) c
WHERE c.parceiro_id = p.id AND p.comissao_padrao_bps IS NULL;--> statement-breakpoint
UPDATE public.parceiros p
SET comissao_condominio_bps = c.bps, updated_at = now()
FROM (
  SELECT DISTINCT ON (parceiro_id) parceiro_id, (comissoes_bps ->> 'CONDOMINIO')::int AS bps
  FROM public.parceiro_contratos
  WHERE status IN ('assinado_parceiro', 'concluido')
    AND versao_modelo < 7
    AND jsonb_typeof(comissoes_bps -> 'CONDOMINIO') = 'number'
  ORDER BY parceiro_id, assinado_em DESC NULLS LAST, created_at DESC
) c
WHERE c.parceiro_id = p.id AND p.comissao_condominio_bps IS NULL;--> statement-breakpoint

-- ── 3. Configuração do módulo (Parceiros → Configurações) ───────────────────
-- Quem aparece como contato do relacionamento. Não muda quem recebe os clientes.
ALTER TABLE public.parceiros_config ADD COLUMN IF NOT EXISTS relacionamento_user_id uuid
  REFERENCES public.users(id) ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE public.parceiros_config ADD COLUMN IF NOT EXISTS relacionamento_cargo text;--> statement-breakpoint
-- Aviso ao admin quando o volume de quem está em CPF passa disto. Nulo = sem aviso.
ALTER TABLE public.parceiros_config ADD COLUMN IF NOT EXISTS limite_volume_cpf_centavos bigint;--> statement-breakpoint
-- off · on · lista de telefones separados por vírgula (teste).
ALTER TABLE public.parceiros_config ADD COLUMN IF NOT EXISTS heloisa_parceiros text NOT NULL DEFAULT 'off';--> statement-breakpoint
ALTER TABLE public.parceiros_config ADD COLUMN IF NOT EXISTS cadastro_publico boolean NOT NULL DEFAULT false;--> statement-breakpoint
INSERT INTO public.parceiros_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;--> statement-breakpoint
UPDATE public.parceiros_config
SET relacionamento_user_id = (
      SELECT id FROM public.users
      WHERE lower(email) = 'gabriel.meirelles@credios.com.br' AND ativo
      LIMIT 1
    ),
    relacionamento_cargo = coalesce(relacionamento_cargo, 'Responsável pelo relacionamento com parceiros')
WHERE id = 1 AND relacionamento_user_id IS NULL;--> statement-breakpoint

-- ── 4. Conversa da Heloísa com quem é ou quer ser parceiro ──────────────────
CREATE TABLE IF NOT EXISTS public.parceiro_conversas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- DDD + 8 últimos dígitos: dois DDDs com o mesmo final não se misturam.
  fone text NOT NULL UNIQUE CHECK (fone ~ '^[0-9]{10}$'),
  -- Como o Meta mandou (wa_id): é para ele que a resposta vai.
  telefone text NOT NULL,
  -- Mesma chave da caixa de entrada (8 últimos dígitos).
  chave text NOT NULL CHECK (chave ~ '^[0-9]{8}$'),
  parceiro_id uuid REFERENCES public.parceiros(id) ON DELETE SET NULL,
  etapa text NOT NULL DEFAULT 'apresentacao',
  situacao text NOT NULL DEFAULT 'ativa'
    CHECK (situacao IN ('ativa', 'humano', 'parou', 'concluida')),
  dados jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- Link do cadastro: só o hash fica aqui.
  token_hash text UNIQUE,
  token_expira_em timestamptz,
  humano_desde timestamptz,
  humano_motivo text,
  falhas integer NOT NULL DEFAULT 0,
  lembretes integer NOT NULL DEFAULT 0,
  ultimo_lembrete_em timestamptz,
  ultima_recebida_em timestamptz,
  ultima_enviada_em timestamptz,
  -- Trava: dois webhooks ao mesmo tempo não respondem duas vezes.
  processando_ate timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_parceiro_conversas_chave ON public.parceiro_conversas (chave);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_parceiro_conversas_parceiro ON public.parceiro_conversas (parceiro_id);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_parceiro_conversas_situacao ON public.parceiro_conversas (situacao, atualizado_em);--> statement-breakpoint

-- Quem escreveu a mensagem automática: nulo = resposta antiga · 'parceiros'.
ALTER TABLE public.whatsapp_avulsas ADD COLUMN IF NOT EXISTS agente text;--> statement-breakpoint

-- ── 5. Limite de tentativas do cadastro público (vale para todas as instâncias) ──
CREATE TABLE IF NOT EXISTS public.parceiro_tentativas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Hash do IP ou do e-mail, nunca o valor.
  chave_hash text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_parceiro_tentativas ON public.parceiro_tentativas (chave_hash, criado_em DESC);--> statement-breakpoint

-- ── 6. Simulações do parceiro: passa a caber o crédito com garantia de imóvel ──
ALTER TABLE public.parceiro_simulacoes ALTER COLUMN condominio_nome DROP NOT NULL;--> statement-breakpoint
ALTER TABLE public.parceiro_simulacoes ALTER COLUMN cnpj DROP NOT NULL;--> statement-breakpoint
ALTER TABLE public.parceiro_simulacoes ADD COLUMN IF NOT EXISTS cliente_nome text;--> statement-breakpoint
ALTER TABLE public.parceiro_simulacoes ADD COLUMN IF NOT EXISTS valor_imovel_centavos bigint;--> statement-breakpoint
ALTER TABLE public.parceiro_simulacoes ADD COLUMN IF NOT EXISTS tipo_imovel text;--> statement-breakpoint
ALTER TABLE public.parceiro_simulacoes DROP CONSTRAINT IF EXISTS chk_parceiro_simulacoes_produto;--> statement-breakpoint
ALTER TABLE public.parceiro_simulacoes ADD CONSTRAINT chk_parceiro_simulacoes_produto CHECK (
  (produto = 'CONDOMINIO' AND condominio_nome IS NOT NULL AND cnpj IS NOT NULL)
  OR (produto = 'CGI' AND cliente_nome IS NOT NULL AND valor_imovel_centavos IS NOT NULL)
);--> statement-breakpoint

-- Juros: uma tabela só para o link do síndico e o portal. Só troca o de fábrica.
UPDATE public.simulacao_condominio_config
SET config = jsonb_set(config, '{prazos}', $j$[
      {"meses": 6, "taxaAm": 2.8}, {"meses": 12, "taxaAm": 2.73}, {"meses": 18, "taxaAm": 2.65},
      {"meses": 24, "taxaAm": 2.58}, {"meses": 36, "taxaAm": 2.5}, {"meses": 48, "taxaAm": 2.43},
      {"meses": 60, "taxaAm": 2.35}
    ]$j$::jsonb),
    updated_at = now()
WHERE NOT EXISTS (
  SELECT 1 FROM jsonb_array_elements(config -> 'prazos') x WHERE (x ->> 'taxaAm')::numeric <> 2.5
);--> statement-breakpoint

-- ── 7. Só o servidor do CRM acessa (RLS ligado, nenhuma política) ───────────
ALTER TABLE public.parceiro_conversas ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.parceiro_conversas FROM PUBLIC, anon, authenticated;--> statement-breakpoint
ALTER TABLE public.parceiro_tentativas ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.parceiro_tentativas FROM PUBLIC, anon, authenticated;--> statement-breakpoint

-- Conferência: assinado_sem_percentual = 0, contato = true, fechadas = 2,
-- menor_juro = 2.35.
SELECT
  (SELECT count(*) FROM public.parceiros
    WHERE 'CGI' = ANY (produtos_contratados) AND comissao_padrao_bps IS NULL) AS assinado_sem_percentual,
  (SELECT relacionamento_user_id IS NOT NULL FROM public.parceiros_config WHERE id = 1) AS contato,
  (SELECT count(*) FROM pg_class c
    WHERE c.oid IN ('public.parceiro_conversas'::regclass, 'public.parceiro_tentativas'::regclass)
      AND c.relrowsecurity
      AND NOT has_table_privilege('anon', c.oid, 'SELECT')
      AND NOT has_table_privilege('authenticated', c.oid, 'SELECT')) AS fechadas,
  (SELECT min((x ->> 'taxaAm')::numeric) FROM public.simulacao_condominio_config,
    jsonb_array_elements(config -> 'prazos') x) AS menor_juro;
