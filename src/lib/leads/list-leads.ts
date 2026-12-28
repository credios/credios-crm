import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  not,
  sql,
} from "drizzle-orm";

import {
  leads as leadsTable,
  slaAlertas,
  users as usersTable,
} from "../../../db/schema";
import { type AppUser } from "@/lib/auth/get-app-user";
import { maskLeadForPerfil } from "@/lib/auth/mascaramento";
import { endOfDayBrt, startOfDayBrt } from "@/lib/datetime/brt";
import { db } from "@/lib/db";
import { condicaoBusca, condicoesAtalhoSaude } from "@/lib/leads/busca";
import { etiquetasIa } from "@/lib/piloto/etiqueta";
import type { EtiquetaIa } from "@/lib/piloto/regras";
import { pilotoIaLigado, sqlEscolheuIa, sqlNoPiloto } from "@/lib/piloto/sql";
import type { ListLeadsQuery, StatusLead } from "@/lib/validators/lead";

export type LeadRow = Awaited<ReturnType<typeof rawQuery>>[number] & {
  /** True se há SLA `primeiro_contato_atrasado` ativo (resolvido_em IS NULL). */
  slaAtrasado?: boolean;
  /** Escolheu ser atendido pela Heloísa (etiqueta "IA"). Marketing não recebe. */
  atendimentoIa?: EtiquetaIa | null;
};

/**
 * Mapeia `sortBy` da query string pra colunas Drizzle.
 * Sempre adiciona um tiebreaker estável (createdAt desc) pra paginação
 * determinística mesmo quando muitos leads têm a mesma chave de ordenação.
 */
function orderingClause(filters: ListLeadsQuery) {
  const dir = filters.sortDir === "asc" ? asc : desc;
  const tiebreaker = desc(leadsTable.createdAt);
  switch (filters.sortBy) {
    case "criado_em":
      return [dir(leadsTable.createdAt)];
    case "atualizado_em":
      return [dir(leadsTable.updatedAt), tiebreaker];
    case "ultimo_contato":
      // NULLS LAST quando desc, NULLS FIRST quando asc não é o que queremos
      // (asc = "menos recente" — quem nunca teve contato vai pro topo, útil
      // pra triagem). NULLS pra final/início conforme direção:
      return [
        sql`${leadsTable.ultimoContato} ${
          filters.sortDir === "asc" ? sql`asc nulls first` : sql`desc nulls last`
        }`,
        tiebreaker,
      ];
    case "nome":
      return [dir(leadsTable.nome), tiebreaker];
    case "valor_credito":
      return [
        sql`${leadsTable.valorCreditoCentavos} ${
          filters.sortDir === "asc" ? sql`asc nulls last` : sql`desc nulls last`
        }`,
        tiebreaker,
      ];
    case "status":
      // Ordenação pela ORDEM do funil (status_lead_config.ordem) — mesma
      // sequência do Kanban (novo → aguardando_resposta → ... → fechado).
      // Subquery escalar; status_lead_config tem 10-20 rows e fica em
      // cache de plano, custo desprezível. NULLS LAST cobre status que
      // não existem mais em status_lead_config (raro mas defensivo).
      return [
        sql`(SELECT ordem FROM public.status_lead_config WHERE key = ${leadsTable.status}) ${
          filters.sortDir === "asc" ? sql`asc nulls last` : sql`desc nulls last`
        }`,
        tiebreaker,
      ];
    case "origem":
      return [
        sql`${leadsTable.origem} ${
          filters.sortDir === "asc" ? sql`asc nulls last` : sql`desc nulls last`
        }`,
        tiebreaker,
      ];
  }
}

async function activeSlaLeadIds(leadIds: string[]): Promise<Set<string>> {
  if (leadIds.length === 0) return new Set();
  const rows = await db
    .select({ leadId: slaAlertas.leadId })
    .from(slaAlertas)
    .where(
      and(
        inArray(slaAlertas.leadId, leadIds),
        eq(slaAlertas.tipo, "primeiro_contato_atrasado"),
        isNull(slaAlertas.resolvidoEm),
      ),
    );
  return new Set(rows.map((r) => r.leadId));
}

/** O que a tela mostra além da linha do banco: primeiro contato atrasado e etiqueta "IA". */
async function completar(rows: Awaited<ReturnType<typeof rawQuery>>, user: AppUser): Promise<LeadRow[]> {
  const [sla, ia] = await Promise.all([
    activeSlaLeadIds(rows.map((r) => r.id)),
    // A etiqueta não pode derrubar a lista.
    user.perfil === "marketing"
      ? new Map<string, EtiquetaIa>()
      : etiquetasIa(rows).catch((e) => {
          console.error("[leads] etiqueta IA falhou:", e);
          return new Map<string, EtiquetaIa>();
        }),
  ]);
  return rows.map((l) => ({
    ...maskLeadForPerfil(l, user.perfil),
    slaAtrasado: sla.has(l.id),
    atendimentoIa: ia.get(l.id) ?? null,
  })) as LeadRow[];
}

export type ListLeadsResult = {
  data: LeadRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

async function rawQuery(
  filters: ListLeadsQuery,
  user: AppUser,
  options: { unbounded?: boolean } = {},
) {
  const where = buildWhere(filters, user);

  const baseQuery = db
    .select({
      id: leadsTable.id,
      nome: leadsTable.nome,
      cpf: leadsTable.cpf,
      whatsapp: leadsTable.whatsapp,
      email: leadsTable.email,
      cidade: leadsTable.cidade,
      estado: leadsTable.estado,
      status: leadsTable.status,
      origem: leadsTable.origem,
      dispositivo: leadsTable.dispositivo,
      produto: leadsTable.produto,
      perfilLead: leadsTable.perfilLead,
      validadoEm: leadsTable.validadoEm,
      consultorId: leadsTable.consultorId,
      consultorNome: usersTable.nome,
      valorCreditoCentavos: leadsTable.valorCreditoCentavos,
      // Saldo devedor: usado pra derivar o "total de crédito buscado" no card
      // (valor buscado + saldo a quitar) quando o imóvel é financiado.
      saldoDevedorCentavos: leadsTable.saldoDevedorCentavos,
      valorImovelCentavos: leadsTable.valorImovelCentavos,
      rendaMensalCentavos: leadsTable.rendaMensalCentavos,
      // Flag derivada: true quando webhook detectou valores fora do range
      // e ninguém revisou ainda. Usada pra badge ⚠️ no Kanban/Lista.
      valoresSuspeitosPendentes: sql<boolean>`
        ${leadsTable.valoresSuspeitos} IS NOT NULL
        AND ${leadsTable.valoresRevisadoEm} IS NULL
      `,
      bancoAprovador: leadsTable.bancoAprovador,
      valorLiberadoCentavos: leadsTable.valorLiberadoCentavos,
      comissaoCentavos: leadsTable.comissaoCentavos,
      ultimoContato: leadsTable.ultimoContato,
      createdAt: leadsTable.createdAt,
      updatedAt: leadsTable.updatedAt,
    })
    .from(leadsTable)
    .leftJoin(usersTable, eq(usersTable.id, leadsTable.consultorId))
    .where(where)
    .orderBy(...orderingClause(filters));

  if (options.unbounded) {
    return await baseQuery.limit(500); // cap defensivo
  }

  const offset = (filters.page - 1) * filters.pageSize;
  return await baseQuery.limit(filters.pageSize).offset(offset);
}

export async function listLeads(
  filters: ListLeadsQuery,
  user: AppUser,
): Promise<ListLeadsResult> {
  const [rows, totals] = await Promise.all([
    rawQuery(filters, user),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(leadsTable)
      .where(buildWhere(filters, user)),
  ]);
  const total = totals[0]?.total ?? 0;
  const data = await completar(rows, user);
  return {
    data,
    pagination: {
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
    },
  };
}

/** Para o Kanban: traz até 500 leads sem paginação, ordenados por created_at desc. */
export async function listLeadsForKanban(
  filters: ListLeadsQuery,
  user: AppUser,
): Promise<LeadRow[]> {
  const rows = await rawQuery(filters, user, { unbounded: true });
  return completar(rows, user);
}

/** Condição única da lista: o mesmo WHERE serve a página, o total e o kanban. */
function buildWhere(filters: ListLeadsQuery, user: AppUser) {
  const conds = [];
  if (user.perfil === "consultor") {
    conds.push(eq(leadsTable.consultorId, user.id));
  }
  if (filters.status.length > 0) {
    conds.push(inArray(leadsTable.status, filters.status as StatusLead[]));
  } else if (!filters.q?.trim()) {
    // Esconde por default status terminais que poluem a lista. Cada categoria
    // tem seu próprio toggle nos filtros — replica comportamento do Notion.
    // Quando há texto de busca, procura em TODOS os status: quem digita o nome
    // de um lead quer achá-lo, esteja ele perdido, desqualificado ou fechado.
    const escondidos: StatusLead[] = [];
    if (!filters.incluirEncerrados) {
      escondidos.push("perdido" as StatusLead);
      escondidos.push("desqualificado" as StatusLead);
    }
    if (!filters.incluirFechados) {
      escondidos.push("fechado" as StatusLead);
    }
    if (escondidos.length > 0) {
      conds.push(not(inArray(leadsTable.status, escondidos)));
    }
  }
  // "__none__" é sentinela do filtro pra leads sem consultor (pool não-
  // atribuído). Qualquer outro valor é tratado como UUID de consultor real.
  if (filters.consultorId === "__none__") {
    conds.push(isNull(leadsTable.consultorId));
  } else if (filters.consultorId) {
    conds.push(eq(leadsTable.consultorId, filters.consultorId));
  }
  // origem (legado) e source (canônico) são mirror — qualquer um filtra
  // a mesma coluna. UI atual envia ambos sincronizados pra retrocompat.
  if (filters.source) conds.push(eq(leadsTable.source, filters.source));
  else if (filters.origem) conds.push(eq(leadsTable.origem, filters.origem));
  // Channel é filtro independente: ou usado sozinho (todos sources daquele
  // canal) ou combinado com source pra restringir mais.
  if (filters.channel) conds.push(eq(leadsTable.channel, filters.channel));
  if (filters.estado) conds.push(eq(leadsTable.estado, filters.estado));
  if (filters.dispositivo) conds.push(eq(leadsTable.dispositivo, filters.dispositivo));
  if (filters.produto) conds.push(eq(leadsTable.produto, filters.produto));
  if (filters.parceiroId === "qualquer") conds.push(isNotNull(leadsTable.parceiroId));
  else if (filters.parceiroId) conds.push(eq(leadsTable.parceiroId, filters.parceiroId));
  if (filters.atendimento && user.perfil !== "marketing") {
    const agora = filters.atendimento === "ia-agora";
    conds.push(sql.raw(sqlEscolheuIa('"leads"."id"')));
    if (agora) {
      conds.push(pilotoIaLigado() ? sql.raw(sqlNoPiloto('"leads"."id"')) : sql`false`);
      conds.push(not(inArray(leadsTable.status, ["fechado", "perdido", "desqualificado"] as StatusLead[])));
    }
  }
  if (filters.valorMin != null)
    conds.push(gte(leadsTable.valorCreditoCentavos, filters.valorMin));
  if (filters.valorMax != null)
    conds.push(lte(leadsTable.valorCreditoCentavos, filters.valorMax));
  if (filters.dataDe)
    conds.push(gte(leadsTable.createdAt, startOfDayBrt(filters.dataDe)));
  if (filters.dataAte)
    conds.push(lte(leadsTable.createdAt, endOfDayBrt(filters.dataAte)));
  const busca = condicaoBusca(filters.q ?? "", user.perfil);
  if (busca) conds.push(busca);
  conds.push(...condicoesAtalhoSaude(filters));
  return conds.length > 0 ? and(...conds) : undefined;
}

/** Lista de consultores ativos (para filtros e selects). */
export async function listConsultoresAtivos() {
  return await db
    .select({
      id: usersTable.id,
      nome: usersTable.nome,
      perfil: usersTable.perfil,
    })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.ativo, true),
        inArray(usersTable.perfil, ["admin", "gerente", "consultor"]),
      ),
    )
    .orderBy(usersTable.nome);
}
