-- Fecha o acesso direto às tabelas pelo login do usuário (2026-12-25).
-- Idempotente. Não altera nem apaga nenhum dado.
-- APLICAR ANTES de ligar o conector do Claude (CLAUDE.md §20).
--
-- Por quê: o Supabase dá, por padrão, leitura e escrita em toda tabela de
-- `public` para `anon` e `authenticated`; quem segurava era só o RLS, que
-- filtra LINHAS. O consultor podia ler e alterar qualquer COLUNA dos leads
-- dele pela API do Supabase, inclusive comissao_centavos, valor_liberado e
-- banco_aprovador — que no CRM são só do admin (§5).
--
-- O CRM não usa esse caminho: tudo passa pelo servidor (Drizzle, dono das
-- tabelas). O navegador só fala com o Supabase para login e tempo real, e a
-- política do tempo real usa função SECURITY DEFINER, que não depende destes
-- privilégios. `service_role` (Storage) fica como está. As políticas de RLS
-- continuam: são a segunda barreira se alguém reabrir o acesso.
--
-- Para desfazer (não recomendado):
--   GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;--> statement-breakpoint

-- Tabela nova também nasce fechada.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;--> statement-breakpoint

-- Tempo real: o login emitido para o conector do Claude (tem `client_id` no
-- token) não ouve canal nenhum — ele só serve para /api/mcp.
-- Mesmo corpo da 0063 + essa primeira checagem.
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
  IF (auth.jwt() ->> 'client_id') IS NOT NULL THEN
    RETURN false;
  END IF;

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

-- Conferência: `tabelas_abertas` = 0, `consultor_le_comissao` = false e
-- `tempo_real_ok` = true.
SELECT
  (SELECT count(*)::int FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relkind IN ('r', 'v', 'm', 'p')
      AND (has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
        OR has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE'))) AS tabelas_abertas,
  has_column_privilege('authenticated', 'public.leads', 'comissao_centavos', 'SELECT') AS consultor_le_comissao,
  has_function_privilege('authenticated', 'public.crm_pode_ouvir_canal(text)', 'EXECUTE') AS tempo_real_ok;
