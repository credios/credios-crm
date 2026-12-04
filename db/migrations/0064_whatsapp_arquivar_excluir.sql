-- Caixa de entrada do WhatsApp: arquivar e excluir conversas (2026-12-04).
-- Aditiva e idempotente. APLICAR ANTES do deploy (o código lê as colunas novas).
--
-- arquivada_em: a conversa sai da lista principal (vai para "Arquivadas") até
--   o cliente escrever de novo — como no WhatsApp. Arquivar também a tira de
--   "Esperando resposta".
-- excluida_em: corte. Na caixa de entrada só aparece o que veio depois dele.
--   As mensagens de número sem cadastro e as dos números acompanhados (tabela
--   whatsapp_avulsas) anteriores ao corte são apagadas de vez; as de lead ficam
--   na ficha do lead (aba Conversa) — só somem da caixa.

ALTER TABLE "whatsapp_conversas" ADD COLUMN IF NOT EXISTS "arquivada_em" timestamptz;--> statement-breakpoint
ALTER TABLE "whatsapp_conversas" ADD COLUMN IF NOT EXISTS "excluida_em" timestamptz;--> statement-breakpoint

-- O canal ao vivo também avisa quando arquivam/excluem (outra aba aberta acompanha).
DROP TRIGGER IF EXISTS trg_crm_whatsapp_estado ON public.whatsapp_conversas;--> statement-breakpoint
CREATE TRIGGER trg_crm_whatsapp_estado
  AFTER INSERT OR UPDATE OF lida_em, resolvida_em, arquivada_em, excluida_em ON public.whatsapp_conversas
  FOR EACH ROW EXECUTE FUNCTION public.crm_broadcast_whatsapp();

-- Conferência:
-- SELECT column_name FROM information_schema.columns
--  WHERE table_name = 'whatsapp_conversas' AND column_name IN ('arquivada_em', 'excluida_em');
