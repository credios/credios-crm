-- Gestão do Programa de Parceiros dentro do CRM (plano de 04/12/2026):
-- módulo de parceiros por usuário, carteira com histórico, contrato por
-- produto (CGI / condomínio) e configuração do módulo.
-- Aditiva e idempotente. APLICAR ANTES do deploy (o código lê as colunas novas).

-- ── Módulo de parceiros por usuário ──────────────────────────────────────────
-- Admin e gerente têm o módulo sempre (na app); a coluna vale para os demais.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "modulo_parceiros" boolean NOT NULL DEFAULT false;--> statement-breakpoint
-- Quem já é responsável por algum parceiro não perde o acesso no dia da mudança.
UPDATE "users" u SET "modulo_parceiros" = true
WHERE u."perfil" = 'consultor'
  AND u."modulo_parceiros" = false
  AND EXISTS (SELECT 1 FROM "parceiros" p WHERE p."consultor_id" = u."id");--> statement-breakpoint

-- ── Parceiros ────────────────────────────────────────────────────────────────
ALTER TABLE "parceiros" ADD COLUMN IF NOT EXISTS "atribuido_por" uuid REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
-- Comissão do crédito para condomínio por parceiro (NULL = 3%, o padrão).
ALTER TABLE "parceiros" ADD COLUMN IF NOT EXISTS "comissao_condominio_bps" integer CHECK ("comissao_condominio_bps" BETWEEN 0 AND 10000);--> statement-breakpoint
-- Produtos cobertos pelo contrato vigente. Derivado: só a app escreve
-- (recalcularProdutosContratados), na assinatura e no cancelamento.
ALTER TABLE "parceiros" ADD COLUMN IF NOT EXISTS "produtos_contratados" text[] NOT NULL DEFAULT '{}';--> statement-breakpoint
-- Parceria encerrada (estágio "encerrado"): quando e por quê.
ALTER TABLE "parceiros" ADD COLUMN IF NOT EXISTS "encerrado_em" timestamptz;--> statement-breakpoint
ALTER TABLE "parceiros" ADD COLUMN IF NOT EXISTS "motivo_encerramento" text;--> statement-breakpoint

-- ── Contratos por produto ────────────────────────────────────────────────────
ALTER TABLE "parceiro_contratos" ADD COLUMN IF NOT EXISTS "produtos" text[];--> statement-breakpoint
ALTER TABLE "parceiro_contratos" ADD COLUMN IF NOT EXISTS "comissoes_bps" jsonb;--> statement-breakpoint
ALTER TABLE "parceiro_contratos" ADD COLUMN IF NOT EXISTS "emitido_por" uuid REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "parceiro_contratos" ADD CONSTRAINT "chk_parceiro_contratos_produtos"
    CHECK ("produtos" IS NULL OR ("produtos" <@ ARRAY['CGI','CONDOMINIO']::text[] AND cardinality("produtos") > 0));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint

-- Contratos já existentes: v1/v2 (portal antigo) cobrem só CGI; v3 a v5, os dois.
UPDATE "parceiro_contratos"
SET "produtos" = CASE WHEN "versao_modelo" >= 3 THEN ARRAY['CGI','CONDOMINIO'] ELSE ARRAY['CGI'] END
WHERE "produtos" IS NULL;--> statement-breakpoint
-- Percentuais: condomínio era fixo em 3% (v3 a v5). CGI: o percentual do
-- cadastro (todos os parceiros antigos estão em 3%).
UPDATE "parceiro_contratos" c
SET "comissoes_bps" = CASE
  WHEN c."versao_modelo" >= 3 THEN jsonb_build_object('CGI', COALESCE(p."comissao_padrao_bps", 300), 'CONDOMINIO', 300)
  ELSE jsonb_build_object('CGI', COALESCE(p."comissao_padrao_bps", 300))
END
FROM "parceiros" p
WHERE p."id" = c."parceiro_id" AND c."comissoes_bps" IS NULL;--> statement-breakpoint

-- Produtos contratados = os do contrato assinado mais recente.
UPDATE "parceiros" p
SET "produtos_contratados" = v."produtos"
FROM (
  SELECT DISTINCT ON ("parceiro_id") "parceiro_id", "produtos"
  FROM "parceiro_contratos"
  WHERE "status" IN ('assinado_parceiro', 'concluido')
  ORDER BY "parceiro_id", "versao_modelo" DESC, "assinado_em" DESC NULLS LAST
) v
WHERE v."parceiro_id" = p."id" AND p."produtos_contratados" = '{}';--> statement-breakpoint

-- ── Histórico da carteira ────────────────────────────────────────────────────
-- Quem foi responsável por cada parceiro, de quando até quando. Permite medir
-- cada responsável pelo período em que teve o parceiro.
CREATE TABLE IF NOT EXISTS "parceiro_carteira_historico" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "parceiro_id" uuid NOT NULL REFERENCES "parceiros"("id") ON DELETE CASCADE,
  "user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "inicio" timestamptz NOT NULL DEFAULT now(),
  "fim" timestamptz,
  "motivo" text,
  "feito_por" uuid REFERENCES "users"("id") ON DELETE SET NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_carteira_historico_parceiro" ON "parceiro_carteira_historico" ("parceiro_id", "inicio" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_carteira_historico_user" ON "parceiro_carteira_historico" ("user_id") WHERE "fim" IS NULL;--> statement-breakpoint
-- No máximo um período em aberto por parceiro.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_carteira_historico_aberto" ON "parceiro_carteira_historico" ("parceiro_id") WHERE "fim" IS NULL;--> statement-breakpoint
INSERT INTO "parceiro_carteira_historico" ("parceiro_id", "user_id", "inicio", "motivo")
SELECT p."id", p."consultor_id", COALESCE(p."atribuido_em", p."created_at"), 'Carga inicial'
FROM "parceiros" p
WHERE p."consultor_id" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "parceiro_carteira_historico" h WHERE h."parceiro_id" = p."id");--> statement-breakpoint
ALTER TABLE "parceiro_carteira_historico" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- ── Configuração do módulo (linha única) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS "parceiros_config" (
  "id" smallint PRIMARY KEY DEFAULT 1 CHECK ("id" = 1),
  -- Lead de condomínio de parceiro vai para o responsável (true) ou segue as
  -- regras de roteamento (false).
  "condominio_para_responsavel" boolean NOT NULL DEFAULT true,
  -- Distribuir candidatos do site (triagem) em rodízio entre quem tem o módulo.
  "distribuir_triagem" boolean NOT NULL DEFAULT false,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "updated_by" uuid REFERENCES "users"("id") ON DELETE SET NULL
);--> statement-breakpoint
INSERT INTO "parceiros_config" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
ALTER TABLE "parceiros_config" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- ── Métricas da lista de parceiros ───────────────────────────────────────────
CREATE INDEX IF NOT EXISTS "idx_leads_parceiro_criado" ON "leads" ("parceiro_id", "created_at" DESC) WHERE "parceiro_id" IS NOT NULL;
