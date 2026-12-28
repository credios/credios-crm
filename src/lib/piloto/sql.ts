import { VALIDADE_ESCOLHA_DIAS } from "@/lib/piloto/regras";

// Trechos de SQL do piloto de atendimento por IA, sem dependências (a cobrança
// de primeiro contato também usa).

/** A chave está ligada para alguém? Desligada, tudo volta a ser como antes. */
export function pilotoIaLigado(): boolean {
  const v = (process.env.PILOTO_IA ?? "").trim();
  return !!v && v !== "off";
}

/** Condição: o lead já escolheu a Heloísa alguma vez, mesmo que o caso já seja do consultor. */
export const sqlEscolheuIa = (id: string) => `${id} IN (
    SELECT p.lead_id FROM public.interacoes p
    WHERE p.tipo::text = 'evento_sistema' AND p.metadata ->> 'kind' IN ('piloto_ia', 'piloto_ia_saiu')
  )`;

/** Condição: o último evento de piloto do lead (`id` = coluna) é a escolha pela Heloísa. */
export const sqlNoPiloto = (id: string) => `COALESCE((
    SELECT p.metadata ->> 'kind' FROM public.interacoes p
    WHERE p.lead_id = ${id} AND p.tipo::text = 'evento_sistema'
      AND p.metadata ->> 'kind' IN ('piloto_ia', 'piloto_ia_saiu')
      AND p.criado_em > now() - interval '${VALIDADE_ESCOLHA_DIAS} days'
    ORDER BY p.criado_em DESC LIMIT 1
  ) = 'piloto_ia', false)`;
