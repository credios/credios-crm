import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { interacoes, leads as leadsTable, users as usersTable } from "../../../db/schema";
import type { AppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { quemFala } from "@/lib/leads/numero-consultor";
import { ehCgi } from "@/lib/produtos";
import { getSimulacaoConfig } from "@/lib/simulador/config";
import { buildProposta, type PropostaFaixaResult } from "@/lib/simulador/faixa";
import { saneSimulacaoConfig, type SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import type { ContatoProposta } from "@/lib/simulador/faixa-pdf";
import { isValidSimulationId } from "@/lib/simulador/simulation-id";

/** O que o evento "Proposta gerada" guarda (POST /api/leads/[id]/proposta). */
type MetaProposta = {
  credit_amount?: unknown;
  property_value?: unknown;
  indexation?: unknown;
  taxa_min_am?: unknown;
  taxa_max_am?: unknown;
  prazos?: unknown;
  prazo_destaque?: unknown;
  validade_dias?: unknown;
  renda_pct?: unknown;
  seguros?: unknown;
  despesas_pct?: unknown;
};

/**
 * Os parâmetros com que a proposta foi gerada. O mesmo número tem de dar sempre
 * o mesmo PDF: se o admin mudar taxa, prazo ou seguro depois, a proposta que o
 * cliente já recebeu não muda. O que o evento não guardou vale o de hoje, menos
 * avaliação e cartório: sem registro, a conta foi feita sem eles.
 */
export function configDaProposta(m: MetaProposta, atual: SimulacaoFaixaConfig): SimulacaoFaixaConfig {
  const faixa =
    m.taxa_min_am != null && m.taxa_max_am != null
      ? { taxaMinAm: Number(m.taxa_min_am), taxaMaxAm: Number(m.taxa_max_am) }
      : undefined;
  const idx = m.indexation === "pre" ? "pre" : "pos";
  return saneSimulacaoConfig({
    ...atual,
    ...(faixa ? { [idx]: faixa } : {}),
    ...(Array.isArray(m.prazos) && m.prazos.length > 0 ? { prazos: m.prazos } : {}),
    ...(m.prazo_destaque != null ? { prazoDestaque: m.prazo_destaque } : {}),
    ...(m.validade_dias != null ? { validadeDias: m.validade_dias } : {}),
    ...(m.renda_pct != null ? { comprometimentoRendaPct: m.renda_pct } : {}),
    ...(m.seguros ? { seguros: m.seguros } : {}),
    despesasPct: m.despesas_pct ?? 0,
  });
}

export type PropostaDoLead =
  | { ok: true; sim: PropostaFaixaResult; contato: ContatoProposta }
  | { ok: false; status: 403 | 404 };

/** Remonta uma proposta já registrada na timeline do lead, pelo número dela. */
export async function propostaDoLead(user: AppUser, leadId: string, numero: string): Promise<PropostaDoLead> {
  // Marketing não opera o lead (telas operacionais fechadas, §5).
  if (user.perfil === "marketing") return { ok: false, status: 403 };
  if (!isValidSimulationId(numero)) return { ok: false, status: 404 };

  const [lead] = await db
    .select({
      nome: leadsTable.nome,
      cpf: leadsTable.cpf,
      tipoPessoa: leadsTable.tipoPessoa,
      produto: leadsTable.produto,
      consultorId: leadsTable.consultorId,
    })
    .from(leadsTable)
    .where(eq(leadsTable.id, leadId))
    .limit(1);
  if (!lead || !ehCgi(lead)) return { ok: false, status: 404 };
  if (!checkPermission(user, "lead.read", { type: "lead", consultorId: lead.consultorId })) {
    return { ok: false, status: 403 };
  }

  const [[evento], atual, consultor] = await Promise.all([
    db
      .select({ metadata: interacoes.metadata, criadoEm: interacoes.criadoEm })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, leadId),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = 'proposta_faixa_gerada'`,
          sql`${interacoes.metadata} ->> 'simulation_id' = ${numero}`,
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(1),
    getSimulacaoConfig(),
    lead.consultorId && lead.consultorId !== user.id
      ? db
          .select({ nome: usersTable.nome, email: usersTable.email })
          .from(usersTable)
          .where(and(eq(usersTable.id, lead.consultorId), eq(usersTable.ativo, true)))
          .limit(1)
          .then((r) => r[0] ?? null)
      : null,
  ]);
  const m = (evento?.metadata ?? {}) as MetaProposta;
  const creditAmount = Number(m.credit_amount);
  if (!evento || !(creditAmount > 0)) return { ok: false, status: 404 };

  // O cliente fala com quem atende o lead; sem dono, com quem gerou a proposta.
  // Só o número de trabalho: o do cadastro (`users.whatsapp`) pode ser pessoal.
  const quem = consultor ?? { nome: user.nome, email: user.email };
  const whatsapp = quemFala(quem).numero;

  return {
    ok: true,
    sim: buildProposta(
      {
        clientName: lead.nome,
        clientCPF: lead.cpf ?? "",
        creditAmount,
        propertyValue: Number(m.property_value) || null,
        indexation: m.indexation === "pre" ? "pre" : "pos",
        tipoPessoa: lead.tipoPessoa,
      },
      configDaProposta(m, atual),
      { simulationId: numero, generatedAt: evento.criadoEm },
    ),
    contato: { nome: quem.nome, email: quem.email, whatsapp: whatsapp ? `+${whatsapp}` : null },
  };
}
