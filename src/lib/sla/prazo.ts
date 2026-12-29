import { SLA_PERFIL_A_MINUTOS_UTEIS, sqlEhPerfilA } from "@/lib/leads/perfil";

// De quando conta o prazo do primeiro contato. Uma regra só para o alerta, a
// Minha mesa e a ficha.
//
// Perfil A (owner, 28/12/2026): os 15 minutos contam do aviso por WhatsApp ao
// consultor, que sai de 5 a 10 minutos depois do cadastro. Os demais contam da
// atribuição.

/** `metadata.kind` do aviso de lead A1/A2 ao consultor. */
export const TIPO_AVISO_LEAD = "aviso_consultor_whatsapp";

/**
 * Sem aviso (ainda na espera, consultor sem WhatsApp, modelo recusado), o
 * relógio começa sozinho esse tanto depois da atribuição ou da tela final do
 * site: nenhum Perfil A fica sem cobrança.
 */
const ESPERA_MAXIMA_DO_AVISO_MIN = SLA_PERFIL_A_MINUTOS_UTEIS;

/** Expressão SQL (timestamptz) do início do prazo; `t` = alias da tabela `leads`. */
export const sqlPrazoDesde = (t: string) => `CASE
    WHEN ${sqlEhPerfilA(`${t}.perfil_lead`)} THEN COALESCE(
      (
        SELECT GREATEST(av.criado_em, ${t}.atribuido_em) FROM public.interacoes av
        WHERE av.lead_id = ${t}.id AND av.tipo::text = 'evento_sistema'
          AND av.metadata ->> 'kind' = '${TIPO_AVISO_LEAD}'
          AND av.metadata ->> 'consultor_id' = ${t}.consultor_id::text
        ORDER BY av.criado_em DESC LIMIT 1
      ),
      GREATEST(${t}.atribuido_em, ${t}.agenda_oferecida_em) + interval '${ESPERA_MAXIMA_DO_AVISO_MIN} minutes'
    )
    ELSE ${t}.atribuido_em
  END`;
