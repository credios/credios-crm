import "server-only";

import { and, desc, inArray, isNull, notInArray } from "drizzle-orm";

import { interacoes, leads as leadsTable } from "../../../db/schema";
import { db } from "@/lib/db";
import { motivoSemDono } from "@/lib/leads/triagem";

export type LeadNovoCard = {
  id: string;
  nome: string;
  produto: string;
  cidade: string | null;
  estado: string | null;
  whatsapp: string | null;
  valorCreditoCentavos: number | null;
  /** Saldo a quitar (imóvel financiado): entra no crédito total e no LTV. */
  saldoDevedorCentavos: number | null;
  valorImovelCentavos: number | null;
  rendaMensalCentavos: number | null;
  tipoImovel: string | null;
  origem: string | null;
  /** `PerfilLead` ou null (só CGI tem perfil). */
  perfil: string | null;
  /** `qualif_whatsapp_status`: o que a Heloísa fez com o lead. */
  heloisa: string | null;
  /** Por que o lead está sem dono, quando o histórico diz. */
  motivoSemDono: string | null;
  createdAt: Date;
};

/** Teto de segurança: a tela mostra a contagem real até aqui. */
const TETO = 1000;

const STATUS_TERMINAIS = ["fechado", "perdido", "desqualificado"];

/**
 * Leads sem consultor atribuído E em status NÃO terminal — a triagem do admin.
 * Ordem: o que chegou por último primeiro (com o acúmulo, quem chegou hoje não
 * pode ficar no fim da página; o recorte "Parados há mais de 30 dias" junta os
 * antigos).
 *
 * Status terminais (fechado/perdido/desqualificado) ficam de fora: já saíram do
 * funil ativo.
 */
export async function listLeadsNovosSemConsultor(): Promise<LeadNovoCard[]> {
  const rows = await db
    .select({
      id: leadsTable.id,
      nome: leadsTable.nome,
      produto: leadsTable.produto,
      cidade: leadsTable.cidade,
      estado: leadsTable.estado,
      whatsapp: leadsTable.whatsapp,
      valorCreditoCentavos: leadsTable.valorCreditoCentavos,
      saldoDevedorCentavos: leadsTable.saldoDevedorCentavos,
      valorImovelCentavos: leadsTable.valorImovelCentavos,
      rendaMensalCentavos: leadsTable.rendaMensalCentavos,
      tipoImovel: leadsTable.tipoImovel,
      origem: leadsTable.origem,
      perfil: leadsTable.perfilLead,
      heloisa: leadsTable.qualifWhatsappStatus,
      createdAt: leadsTable.createdAt,
    })
    .from(leadsTable)
    .where(
      and(isNull(leadsTable.consultorId), notInArray(leadsTable.status, STATUS_TERMINAIS)),
    )
    .orderBy(desc(leadsTable.createdAt), desc(leadsTable.id))
    .limit(TETO);
  if (rows.length === 0) return [];

  // Os eventos que o sistema gravou (criação, distribuição, devolução) dizem por
  // que o lead ficou sem dono. Mais novos primeiro.
  const eventos = await db
    .select({
      leadId: interacoes.leadId,
      conteudo: interacoes.conteudo,
    })
    .from(interacoes)
    .where(
      and(
        inArray(
          interacoes.leadId,
          rows.map((r) => r.id),
        ),
        inArray(interacoes.tipo, ["evento_sistema", "mudanca_atribuicao"]),
      ),
    )
    .orderBy(desc(interacoes.criadoEm));
  const porLead = new Map<string, { conteudo: string | null }[]>();
  for (const e of eventos) {
    const lista = porLead.get(e.leadId) ?? [];
    lista.push({ conteudo: e.conteudo });
    porLead.set(e.leadId, lista);
  }

  return rows.map((r) => ({ ...r, motivoSemDono: motivoSemDono(porLead.get(r.id) ?? []) }));
}
