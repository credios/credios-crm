-- Categorias de lead de CGI definidas em 29/12/2026: AA, A e B, com o número do
-- score (1 = 700 ou mais; 2 = 600 a 699; sem número = score não consultado).
-- Mesma régua de src/lib/leads/perfil.ts. APLICAR ANTES do deploy (o código lê
-- `score_credito`). Idempotente. Roda numa transação só.

ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "score_credito" integer;--> statement-breakpoint

-- Preenche o histórico sem mexer em `updated_at` nem disparar o tempo real.
ALTER TABLE "leads" DISABLE TRIGGER USER;--> statement-breakpoint
UPDATE "leads" l SET "score_credito" = s.score
FROM (
  SELECT l2.id, (
    SELECT c.score FROM "consultas_score" c
    WHERE c.lead_id = l2.id
       OR (COALESCE(l2.cpf, '') <> '' AND regexp_replace(c.cpf, '\D', '', 'g') = regexp_replace(l2.cpf, '\D', '', 'g'))
    ORDER BY (c.lead_id = l2.id) DESC, c.criado_em DESC
    LIMIT 1
  ) AS score
  FROM "leads" l2
  WHERE l2.produto = 'CGI'
) s
WHERE s.id = l.id AND s.score IS NOT NULL AND l.score_credito IS DISTINCT FROM s.score;--> statement-breakpoint
ALTER TABLE "leads" ENABLE TRIGGER USER;--> statement-breakpoint

DROP INDEX IF EXISTS "idx_leads_perfil";--> statement-breakpoint
ALTER TABLE "leads" ALTER COLUMN "perfil_lead" SET EXPRESSION AS (
  CASE
    WHEN "produto" <> 'CGI' THEN NULL
    WHEN COALESCE("valor_imovel_centavos", 0) < 90000000
      OR COALESCE("valor_credito_centavos", 0) < 30000000 THEN 'padrao'
    WHEN substring("tipo_imovel_detalhes" from '.*\[WhatsApp\] Lote com dívida na loteadora: ([^\n]*)') = 'sim' THEN 'B'
    WHEN NOT COALESCE(
      substring("tipo_imovel_detalhes" from '.*\[WhatsApp\] Imóvel confirmado pelo cliente: ([^\n]*)')
        IN ('residencial (casa ou apartamento)', 'terreno dentro de condomínio'),
      CASE
        WHEN COALESCE("tipo_imovel", '') ~* 'terreno|lote' THEN
          ("tipo_imovel" || ' ' || COALESCE("tipo_imovel_detalhes", '')) ~* 'condom[ií]nio'
          AND ("tipo_imovel" || ' ' || COALESCE("tipo_imovel_detalhes", '')) !~* 'fora d[eo] condom[ií]nio'
        ELSE COALESCE("tipo_imovel", '') ~* 'casa|apartamento'
      END
    ) THEN 'B'
    WHEN "score_credito" < 600 THEN 'B'
    ELSE
      CASE WHEN "valor_imovel_centavos" >= 150000000 AND "valor_credito_centavos" >= 70000000
        THEN 'AA' ELSE 'A' END
      || CASE WHEN "score_credito" >= 700 THEN '1' WHEN "score_credito" >= 600 THEN '2' ELSE '' END
  END
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_leads_perfil" ON "leads" ("perfil_lead")
  WHERE "perfil_lead" IN ('AA1', 'AA2', 'AA', 'A1', 'A2', 'A');--> statement-breakpoint

-- Quem recebe cada categoria não muda: crédito a partir de R$ 500 mil vai para
-- o Gabriel; abaixo, para o Rodrigo. 'A1' e 'A2' ficam na lista só até o deploy
-- (o código anterior compara por eles); o motor novo compara a categoria.
UPDATE "regras_roteamento"
SET "nome" = 'AA, A e B com crédito a partir de R$ 500 mil → Gabriel',
    "condicoes" = '{"perfil_in": ["AA", "A", "B", "A1", "A2"], "valor_credito_min": 50000000}'::jsonb
WHERE "nome" = 'Perfil A1 → Gabriel';--> statement-breakpoint
UPDATE "regras_roteamento"
SET "nome" = 'AA, A e B com crédito abaixo de R$ 500 mil → Rodrigo',
    "condicoes" = '{"perfil_in": ["AA", "A", "B", "A1", "A2"]}'::jsonb
WHERE "nome" = 'Perfil A2 → Rodrigo';
