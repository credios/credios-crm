import { and, ilike, inArray, not, or, sql, type SQL } from "drizzle-orm";

import { leads } from "../../../db/schema";
import type { ListLeadsQuery } from "@/lib/validators/lead";

/**
 * Busca de leads (lista, kanban e busca rápida).
 *
 * Telefone e CPF são gravados em formatos diferentes (`+5547999999999`, CPF só
 * com dígitos em 614 leads e com pontuação em 49), e quem busca digita de
 * qualquer jeito: "(47) 99999-9999", "47 99999", "123.456.789-00". Quando o
 * texto parece telefone ou documento, compara também só os dígitos.
 */

/** Só os algarismos 0-9 (a busca é numérica; não é validação de CNPJ). */
export function somenteDigitos(valor: string): string {
  return valor.replace(/[^0-9]/g, "");
}

/** O texto é só dígitos e pontuação de telefone/CPF/CNPJ, com 3+ dígitos. */
export function pareceTelefoneOuDocumento(texto: string): boolean {
  return /^[\d\s().+\-/]+$/.test(texto.trim()) && somenteDigitos(texto).length >= 3;
}

/**
 * Condição de busca por texto. `undefined` quando o texto é vazio.
 *
 * Marketing casa só pelo nome: a busca não pode virar oráculo para confirmar
 * se um CPF, e-mail ou telefone existe.
 */
export function condicaoBusca(texto: string, perfil: string): SQL | undefined {
  const termo = texto.trim();
  if (!termo) return undefined;
  const like = `%${termo}%`;

  if (perfil === "marketing") return ilike(leads.nome, like);

  const partes: SQL[] = [
    ilike(leads.nome, like),
    ilike(leads.email, like),
    ilike(leads.cpf, like),
    ilike(leads.whatsapp, like),
  ];
  if (pareceTelefoneOuDocumento(termo)) {
    const digitos = `%${somenteDigitos(termo)}%`;
    partes.push(
      sql`regexp_replace(coalesce(${leads.cpf}, ''), '[^0-9]', '', 'g') like ${digitos}`,
      sql`regexp_replace(coalesce(${leads.whatsapp}, ''), '[^0-9]', '', 'g') like ${digitos}`,
    );
  }
  return or(...partes);
}

// ---------------------------------------------------------------------------
// Atalhos dos cartões de saúde (Meu desempenho → "Ver lista")
//
// Espelham, condição por condição, `fetchSaudePipeline` em
// `src/lib/reports/queries.ts`: o número do cartão e o total da lista abertos
// pelo link têm de bater.
// ---------------------------------------------------------------------------

const TERMINAIS = ["fechado", "perdido", "desqualificado"];

/** Última interação manual: ignora mudança de status, de atribuição e sistema. */
const ultimaInteracaoManual = sql`(
  SELECT MAX(i.criado_em) FROM public.interacoes i
  WHERE i.lead_id = ${leads.id}
    AND i.tipo NOT IN ('mudanca_status', 'mudanca_atribuicao', 'evento_sistema')
)`;

export function condicoesAtalhoSaude(
  filtros: Pick<ListLeadsQuery, "ultimoContato" | "sla" | "acao">,
): SQL[] {
  const conds: SQL[] = [];
  const ativo = not(inArray(leads.status, TERMINAIS));

  if (filtros.ultimoContato === "esfriando") {
    conds.push(
      and(
        ativo,
        sql`(
          (${ultimaInteracaoManual} IS NULL AND ${leads.atribuidoEm} < NOW() - INTERVAL '5 days')
          OR ${ultimaInteracaoManual} < NOW() - INTERVAL '5 days'
        )`,
      )!,
    );
  }
  if (filtros.sla === "atrasado") {
    conds.push(
      and(
        ativo,
        sql`${leads.status} = 'novo'
          AND ${leads.atribuidoEm} IS NOT NULL
          AND ${leads.atribuidoEm} < NOW() - INTERVAL '30 minutes'
          AND ${ultimaInteracaoManual} IS NULL`,
      )!,
    );
  }
  if (filtros.acao === "pendente") {
    conds.push(
      and(
        ativo,
        sql`(
          (${leads.status} = 'novo' AND ${leads.atribuidoEm} < NOW() - INTERVAL '2 hours')
          OR (${leads.status} = 'conversa_inicial'
              AND COALESCE(${ultimaInteracaoManual}, ${leads.atribuidoEm}) < NOW() - INTERVAL '24 hours')
          OR (${leads.status} = 'aguardando_documentacao'
              AND ${leads.updatedAt} < NOW() - INTERVAL '5 days')
        )`,
      )!,
    );
  }
  return conds;
}
