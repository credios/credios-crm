-- Campanha Meta Ads CGI (plano de 29/11/2026): sinal de mídia, perfil do lead,
-- correspondência da Conversions API e roteamento em dois níveis.
-- Aditiva e idempotente. APLICAR ANTES do deploy (o código lê as colunas novas).

ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "client_ip" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "client_user_agent" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "meta_campaign_id" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "meta_adset_id" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "meta_ad_id" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "imovel_titular" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "validado_em" timestamptz;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "validado_por" uuid REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint

-- Perfil do lead (só CGI): coluna GERADA, vale pra todo caminho que grava
-- valores. Mesma régua de src/lib/leads/perfil.ts.
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "perfil_lead" text GENERATED ALWAYS AS (
  CASE
    WHEN "produto" <> 'CGI' THEN NULL
    WHEN "valor_imovel_centavos" >= 200000000 THEN 'A1'
    WHEN "valor_imovel_centavos" >= 100000000 AND "valor_credito_centavos" >= 50000000 THEN 'A1'
    WHEN "valor_imovel_centavos" >= 100000000 THEN 'A2'
    ELSE 'padrao'
  END
) STORED;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_leads_perfil" ON "leads" ("perfil_lead") WHERE "perfil_lead" IN ('A1', 'A2');--> statement-breakpoint

-- Registro dos eventos enviados à Conversions API: um por lead+evento.
CREATE TABLE IF NOT EXISTS "capi_eventos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "lead_id" uuid NOT NULL REFERENCES "leads"("id") ON DELETE CASCADE,
  "evento" text NOT NULL,
  "event_id" text NOT NULL,
  "valor" integer,
  "status" text NOT NULL DEFAULT 'pendente',
  "erro" text,
  "tentativas" integer NOT NULL DEFAULT 0,
  "criado_em" timestamptz NOT NULL DEFAULT now(),
  "enviado_em" timestamptz
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "capi_eventos_lead_evento" ON "capi_eventos" ("lead_id", "evento");--> statement-breakpoint
ALTER TABLE "capi_eventos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- Roteamento em dois níveis (editável em Configurações → Roteamento).
-- A1 → sócio (perfil admin, primeiro nome Gabriel); A2 → consultor Rodrigo.
-- As regras nascem DESLIGADAS: o motor anterior ignora `perfil_in` e trataria
-- cada uma como "vale para todo lead". Ligar só depois do deploy do código novo.
INSERT INTO "regras_roteamento" ("nome", "ativa", "prioridade", "condicoes", "acao", "parametros")
SELECT 'Perfil A1 → Gabriel', false, 100,
       jsonb_build_object('perfil_in', jsonb_build_array('A1')),
       'atribuir_usuario',
       jsonb_build_object('usuario_id', u."id")
FROM "users" u
WHERE u."perfil" = 'admin' AND u."ativo" AND u."nome" ILIKE 'Gabriel%'
  AND NOT EXISTS (SELECT 1 FROM "regras_roteamento" r WHERE r."nome" = 'Perfil A1 → Gabriel')
LIMIT 1;--> statement-breakpoint

INSERT INTO "regras_roteamento" ("nome", "ativa", "prioridade", "condicoes", "acao", "parametros")
SELECT 'Perfil A2 → Rodrigo', false, 90,
       jsonb_build_object('perfil_in', jsonb_build_array('A2')),
       'atribuir_usuario',
       jsonb_build_object('usuario_id', u."id")
FROM "users" u
WHERE u."perfil" = 'consultor' AND u."ativo" AND u."nome" ILIKE 'Rodrigo%'
  AND NOT EXISTS (SELECT 1 FROM "regras_roteamento" r WHERE r."nome" = 'Perfil A2 → Rodrigo')
LIMIT 1;
