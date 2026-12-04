-- Caixa de entrada do WhatsApp da Credios, só para o admin (2026-12-04).
-- Aditiva e idempotente. APLICAR ANTES do deploy (o código lê as tabelas novas
-- e o webhook passa a gravar nelas).
--
-- Por quê: mensagem de número SEM cadastro não era gravada em lugar nenhum —
-- a Heloísa respondia "faça a simulação" (a cada mensagem) e ninguém da equipe
-- via. Agora fica tudo no CRM, numa tela tipo WhatsApp Web em
-- /admin/whatsapp, com resposta pelo número da Credios (janela de 24h do Meta).
--
-- Conversa = um telefone. A chave é a dos ÚLTIMOS 8 DÍGITOS, a mesma régua com
-- que a Heloísa acha o lead (acharLead, em src/lib/whatsapp/responder.ts):
-- assim o "9" a mais ou a menos dos celulares brasileiros não separa a pessoa
-- em duas conversas. Mensagens de lead continuam em `interacoes`; as de quem
-- não tem cadastro vão para `whatsapp_avulsas`. A tela junta as duas pela chave.

-- 1. Chave da conversa. Espelho de `chaveWhatsapp` (src/lib/whatsapp/inbox/regras.ts).
CREATE OR REPLACE FUNCTION public.wa_chave(telefone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT right(regexp_replace(coalesce(telefone, ''), '[^0-9]', '', 'g'), 8)
$$;--> statement-breakpoint

-- Achar os leads de uma conversa sem varrer a tabela.
CREATE INDEX IF NOT EXISTS "idx_leads_wa_chave" ON "leads" (public.wa_chave("whatsapp")) WHERE "whatsapp" IS NOT NULL;--> statement-breakpoint

-- 2. Mensagens que não vão para a timeline do lead: no número da Heloísa
--    ("principal"), as de números sem cadastro; nos números de consultores que
--    o admin acompanha (ex.: o do Rodrigo, coexistência com o app do celular),
--    todas — recebidas e as que ele envia pelo celular (`ecoada`).
CREATE TABLE IF NOT EXISTS "whatsapp_avulsas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- "principal" = número da Heloísa; senão, o phone_number_id do Meta.
  "numero" text NOT NULL DEFAULT 'principal',
  "chave" text NOT NULL CHECK ("chave" ~ '^[0-9]{8}$'),
  -- Número como o Meta mandou (wa_id): é para ele que a resposta vai.
  "telefone" text NOT NULL,
  "direcao" text NOT NULL CHECK ("direcao" IN ('recebida', 'enviada')),
  "conteudo" text,
  -- Nome que a pessoa usa no WhatsApp (contacts[].profile.name do Meta).
  "nome_perfil" text,
  "wamid" text,
  -- Envio pela tela: o navegador manda um id próprio; repetir o pedido não
  -- manda a mensagem duas vezes.
  "client_id" uuid,
  -- Resposta automática da Heloísa ("não localizei seu cadastro").
  "automatica" boolean NOT NULL DEFAULT false,
  -- Enviada pelo consultor no app do celular (cópia do Meta, smb_message_echoes).
  "ecoada" boolean NOT NULL DEFAULT false,
  "autor_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  -- {"storagePath": "...", "mime": "...", "nome": "..."}
  "midia" jsonb,
  -- Status do Meta: delivered | read | failed.
  "entrega" text,
  "entrega_erro" text,
  "criado_em" timestamptz NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_whatsapp_avulsas_chave" ON "whatsapp_avulsas" ("numero", "chave", "criado_em" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_whatsapp_avulsas_criado" ON "whatsapp_avulsas" ("criado_em" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_whatsapp_avulsas_wamid" ON "whatsapp_avulsas" ("wamid") WHERE "wamid" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uq_whatsapp_avulsas_client_id" ON "whatsapp_avulsas" ("client_id") WHERE "client_id" IS NOT NULL;--> statement-breakpoint

-- 3. Estado de cada conversa na tela (uma linha por chave, criada quando
--    precisa): até quando foi lida, se foi dada como resolvida e quando saiu a
--    última resposta automática para número sem cadastro (no máximo 1 a cada 24h).
CREATE TABLE IF NOT EXISTS "whatsapp_conversas" (
  "numero" text NOT NULL DEFAULT 'principal',
  "chave" text NOT NULL CHECK ("chave" ~ '^[0-9]{8}$'),
  "lida_em" timestamptz,
  "resolvida_em" timestamptz,
  "resolvida_por" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "auto_resposta_em" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("numero", "chave")
);--> statement-breakpoint

-- Conversas que já existem entram como lidas: sem isto a tela abriria com
-- centenas de "não lidas" do histórico.
INSERT INTO "whatsapp_conversas" ("numero", "chave", "lida_em")
SELECT DISTINCT 'principal', public.wa_chave(l.whatsapp), now()
FROM public.interacoes i
JOIN public.leads l ON l.id = i.lead_id
WHERE i.tipo IN ('whatsapp_recebido', 'whatsapp_enviado')
  AND (i.metadata ->> 'canal') = 'whatsapp_ia'
  AND public.wa_chave(l.whatsapp) ~ '^[0-9]{8}$'
ON CONFLICT ("numero", "chave") DO NOTHING;--> statement-breakpoint

-- 4. Só as mensagens do número da Credios (a lista de conversas lê só elas).
--    Em 12/2026 a tabela tem ~11 mil linhas: o índice fica pronto em
--    milissegundos (sem CONCURRENTLY, que não roda dentro de transação).
CREATE INDEX IF NOT EXISTS "idx_interacoes_whatsapp_ia" ON "interacoes" ("criado_em" DESC)
  WHERE "tipo" IN ('whatsapp_recebido', 'whatsapp_enviado')
    AND ("metadata" ->> 'canal') = 'whatsapp_ia';--> statement-breakpoint

-- Resposta pela tela: o id que o navegador manda é único — pedido repetido
-- (rede caiu, clique duplo) nunca grava nem envia duas vezes.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_interacoes_client_id" ON "interacoes" (("metadata" ->> 'client_id'))
  WHERE ("metadata" ->> 'client_id') IS NOT NULL;--> statement-breakpoint

-- 5. RLS sem policy = deny total (acesso só server-side, Drizzle como owner).
ALTER TABLE "whatsapp_avulsas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "whatsapp_conversas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

-- 6. Tempo real: canal privado `crm:whatsapp`, só para admin. Payload sem
--    conteúdo (origem, chave e ids) — a tela busca o resto pela API.
--    Mesmo corpo da 0056 + o ramo de `crm:whatsapp`.
CREATE OR REPLACE FUNCTION public.crm_pode_ouvir_canal(canal text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  u record;
  lead_id uuid;
BEGIN
  SELECT perfil::text AS perfil, ativo INTO u
  FROM public.users WHERE id = auth.uid();
  IF NOT FOUND OR NOT u.ativo THEN
    RETURN false;
  END IF;

  IF canal = 'crm:leads' THEN
    RETURN true;
  END IF;

  -- Caixa de entrada do WhatsApp: só admin.
  IF canal = 'crm:whatsapp' THEN
    RETURN u.perfil = 'admin';
  END IF;

  IF canal ~ '^crm:lead:[0-9a-f-]{36}$' THEN
    -- Timeline e anotações: marketing não vê as telas operacionais (§5).
    IF u.perfil IN ('admin', 'gerente') THEN
      RETURN true;
    END IF;
    IF u.perfil = 'consultor' THEN
      lead_id := substring(canal FROM 10)::uuid;
      RETURN EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = lead_id AND l.consultor_id = auth.uid()
      );
    END IF;
  END IF;

  RETURN false;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION public.crm_pode_ouvir_canal(text) FROM public, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.crm_pode_ouvir_canal(text) TO authenticated;--> statement-breakpoint

-- Publicação. Falhar em publicar NUNCA derruba a escrita: erro vira aviso.
CREATE OR REPLACE FUNCTION public.crm_broadcast_whatsapp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  k text;
  p jsonb;
BEGIN
  BEGIN
    IF TG_TABLE_NAME = 'interacoes' THEN
      SELECT public.wa_chave(l.whatsapp) INTO k FROM public.leads l WHERE l.id = NEW.lead_id;
      p := jsonb_build_object('origem', 'lead', 'numero', 'principal', 'chave', k, 'id', NEW.id, 'lead_id', NEW.lead_id, 'op', TG_OP);
    ELSIF TG_TABLE_NAME = 'whatsapp_avulsas' THEN
      p := jsonb_build_object('origem', 'avulsa', 'numero', NEW.numero, 'chave', NEW.chave, 'id', NEW.id, 'op', TG_OP);
    ELSE
      p := jsonb_build_object('origem', 'estado', 'numero', NEW.numero, 'chave', NEW.chave, 'op', TG_OP);
    END IF;
    PERFORM realtime.send(p, 'whatsapp', 'crm:whatsapp', true);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'crm_broadcast_whatsapp: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION public.crm_broadcast_whatsapp() FROM public, anon, authenticated;--> statement-breakpoint

-- Interação nova do número da Credios (mensagem do cliente, da Heloísa ou da
-- equipe) e mudança de entrega (✓✓ entregue/lido, falhou). O WHEN filtra no
-- próprio Postgres: as demais interações nem chamam a função.
DROP TRIGGER IF EXISTS trg_crm_whatsapp_interacao_ins ON public.interacoes;--> statement-breakpoint
CREATE TRIGGER trg_crm_whatsapp_interacao_ins
  AFTER INSERT ON public.interacoes
  FOR EACH ROW
  WHEN (NEW.tipo IN ('whatsapp_recebido', 'whatsapp_enviado')
    AND (NEW.metadata ->> 'canal') = 'whatsapp_ia')
  EXECUTE FUNCTION public.crm_broadcast_whatsapp();--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_crm_whatsapp_interacao_upd ON public.interacoes;--> statement-breakpoint
CREATE TRIGGER trg_crm_whatsapp_interacao_upd
  AFTER UPDATE OF metadata ON public.interacoes
  FOR EACH ROW
  WHEN (NEW.tipo IN ('whatsapp_recebido', 'whatsapp_enviado')
    AND (NEW.metadata ->> 'canal') = 'whatsapp_ia'
    AND (OLD.metadata ->> 'entrega') IS DISTINCT FROM (NEW.metadata ->> 'entrega'))
  EXECUTE FUNCTION public.crm_broadcast_whatsapp();--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_crm_whatsapp_avulsa ON public.whatsapp_avulsas;--> statement-breakpoint
CREATE TRIGGER trg_crm_whatsapp_avulsa
  AFTER INSERT OR UPDATE ON public.whatsapp_avulsas
  FOR EACH ROW EXECUTE FUNCTION public.crm_broadcast_whatsapp();--> statement-breakpoint

-- Lida/resolvida: mantém a tela igual em duas abas ou aparelhos abertos.
-- (A marca da resposta automática não interessa à tela.)
DROP TRIGGER IF EXISTS trg_crm_whatsapp_estado ON public.whatsapp_conversas;--> statement-breakpoint
CREATE TRIGGER trg_crm_whatsapp_estado
  AFTER INSERT OR UPDATE OF lida_em, resolvida_em ON public.whatsapp_conversas
  FOR EACH ROW EXECUTE FUNCTION public.crm_broadcast_whatsapp();

-- Conferência (2 tabelas com rls = true; 5 gatilhos; função de canal com o ramo novo):
-- SELECT relname, relrowsecurity AS rls FROM pg_class WHERE relname IN ('whatsapp_avulsas','whatsapp_conversas');
-- SELECT tgname FROM pg_trigger WHERE tgname LIKE 'trg_crm_whatsapp%';
-- SELECT public.wa_chave('+55 (47) 99999-8888');  -- 99998888
-- SELECT count(*) FROM whatsapp_conversas;         -- conversas que já existiam, todas lidas
-- SELECT indexname FROM pg_indexes WHERE indexname IN ('idx_leads_wa_chave','uq_interacoes_client_id','idx_interacoes_whatsapp_ia');
