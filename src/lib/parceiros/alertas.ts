import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

// "Precisa de você": os sinais que pedem ação no módulo de parceiros (plano de
// 04/12/2026, 5.5). Uma consulta só, por escopo: a carteira de quem está
// logado, ou todos (admin/gerente). Alertas financeiros e de contra-assinatura
// só para o admin. Ficam no módulo Parceiros — a Minha Mesa não recebe isso.

export type TipoAlerta =
  | "triagem"
  | "sem_responsavel_valido"
  | "sem_primeiro_contato"
  | "prospect_parado"
  | "contrato_parado"
  | "falta_credios"
  | "convite_nao_aceito"
  | "ativo_sem_indicacao"
  | "esfriando"
  | "indicacao_sem_atendimento"
  | "comissao_vencendo"
  | "pix_ausente";

export const ALERTA_ROTULO: Record<TipoAlerta, string> = {
  triagem: "Aguardando triagem",
  sem_responsavel_valido: "Responsável sem acesso ao módulo",
  sem_primeiro_contato: "Sem 1º contato há 24h",
  prospect_parado: "Parado há 14 dias",
  contrato_parado: "Contrato sem assinatura há 7 dias",
  falta_credios: "Falta a Credios assinar o contrato",
  convite_nao_aceito: "Convite ao portal não aceito",
  ativo_sem_indicacao: "Ativo há 30 dias sem indicar",
  esfriando: "Sem indicar há 60 dias",
  indicacao_sem_atendimento: "Indicação sem atendimento há 24h",
  comissao_vencendo: "Comissão vencendo ou vencida",
  pix_ausente: "Comissão a pagar sem chave PIX",
};

/** Ordem de urgência (menor = mais urgente). */
const PRIORIDADE: Record<TipoAlerta, number> = {
  falta_credios: 1,
  comissao_vencendo: 2,
  indicacao_sem_atendimento: 3,
  triagem: 4,
  sem_responsavel_valido: 5,
  sem_primeiro_contato: 6,
  pix_ausente: 7,
  contrato_parado: 8,
  convite_nao_aceito: 9,
  prospect_parado: 10,
  ativo_sem_indicacao: 11,
  esfriando: 12,
};

export type AlertaParceiro = {
  parceiroId: string;
  nome: string;
  tipo: TipoAlerta;
  rotulo: string;
};

export type EscopoAlertas = { todos: true; admin: boolean } | { todos: false; userId: string };

export async function alertasDeParceiros(escopo: EscopoAlertas): Promise<AlertaParceiro[]> {
  const todos = escopo.todos;
  const admin = escopo.todos ? escopo.admin : false;
  const userId = escopo.todos ? null : escopo.userId;

  const rows = await db.execute<{ parceiro_id: string; nome: string; tipo: TipoAlerta }>(sql`
    WITH p AS (
      SELECT p.*
      FROM public.parceiros p
      WHERE (${todos} OR p.consultor_id = ${userId}::uuid)
    ),
    ult AS (
      SELECT l.parceiro_id, max(l.created_at) AS ultima, count(*) AS total
      FROM public.leads l
      WHERE l.parceiro_id IN (SELECT id FROM p)
      GROUP BY l.parceiro_id
    )
    SELECT p.id AS parceiro_id, p.nome, 'triagem'::text AS tipo
      FROM p WHERE ${todos} AND p.status = 'novo' AND p.consultor_id IS NULL
    UNION ALL
    SELECT p.id, p.nome, 'sem_responsavel_valido'
      FROM p JOIN public.users u ON u.id = p.consultor_id
      WHERE ${todos} AND p.status NOT IN ('perdido', 'encerrado')
        AND (u.ativo = false OR (u.perfil NOT IN ('admin', 'gerente') AND u.modulo_parceiros = false)
             OR u.perfil = 'marketing')
    UNION ALL
    SELECT p.id, p.nome, 'sem_primeiro_contato'
      FROM p WHERE p.consultor_id IS NOT NULL AND p.status = 'novo'
        AND p.ultimo_contato IS NULL AND p.atribuido_em < now() - interval '24 hours'
    UNION ALL
    SELECT p.id, p.nome, 'prospect_parado'
      FROM p WHERE p.status IN ('em_contato', 'reuniao', 'proposta_enviada')
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '14 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'contrato_parado'
      FROM p JOIN public.parceiro_contratos c ON c.parceiro_id = p.id
      WHERE c.status IN ('enviado', 'visualizado') AND c.created_at < now() - interval '7 days'
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '3 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'falta_credios'
      FROM p JOIN public.parceiro_contratos c ON c.parceiro_id = p.id
      WHERE ${admin} AND c.status = 'assinado_parceiro' AND c.assinado_em < now() - interval '1 day'
    UNION ALL
    SELECT p.id, p.nome, 'convite_nao_aceito'
      FROM p JOIN public.parceiro_usuarios pu ON pu.parceiro_id = p.id
      WHERE p.portal_acesso = 'convidado' AND pu.senha_hash IS NULL
        AND (pu.convite_expira_em < now() OR pu.updated_at < now() - interval '5 days')
    UNION ALL
    SELECT p.id, p.nome, 'ativo_sem_indicacao'
      FROM p LEFT JOIN ult ON ult.parceiro_id = p.id
      WHERE p.status = 'ativo' AND ult.parceiro_id IS NULL
        AND coalesce(p.ativo_em, p.created_at) < now() - interval '30 days'
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '14 days'
    UNION ALL
    SELECT p.id, p.nome, 'esfriando'
      FROM p JOIN ult ON ult.parceiro_id = p.id
      WHERE p.status = 'ativo' AND ult.ultima < now() - interval '60 days'
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '14 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'indicacao_sem_atendimento'
      FROM p JOIN public.leads l ON l.parceiro_id = p.id
      WHERE l.status = 'novo' AND l.created_at < now() - interval '24 hours'
        AND l.created_at > now() - interval '30 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'comissao_vencendo'
      FROM p JOIN public.parceiro_comissoes pc ON pc.parceiro_id = p.id
      WHERE ${admin} AND pc.status = 'a_pagar' AND pc.vencimento IS NOT NULL
        AND pc.vencimento <= (now() AT TIME ZONE 'America/Sao_Paulo')::date + 3
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'pix_ausente'
      FROM p JOIN public.parceiro_comissoes pc ON pc.parceiro_id = p.id
      WHERE ${admin} AND pc.status = 'a_pagar' AND coalesce(p.pix_chave, '') = ''
  `);

  return [...rows]
    .map((r) => ({
      parceiroId: r.parceiro_id,
      nome: r.nome,
      tipo: r.tipo,
      rotulo: ALERTA_ROTULO[r.tipo] ?? r.tipo,
    }))
    .sort((a, b) => PRIORIDADE[a.tipo] - PRIORIDADE[b.tipo] || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Escopo de alertas para um usuário do CRM. */
export function escopoDoUsuario(u: { id: string; perfil: string }): EscopoAlertas {
  return u.perfil === "admin" || u.perfil === "gerente"
    ? { todos: true, admin: u.perfil === "admin" }
    : { todos: false, userId: u.id };
}

/** Por parceiro: o alerta mais urgente (para a coluna da lista e o "Próximo passo"). */
export function alertaPrincipalPorParceiro(alertas: AlertaParceiro[]): Map<string, AlertaParceiro> {
  const m = new Map<string, AlertaParceiro>();
  for (const a of alertas) if (!m.has(a.parceiroId)) m.set(a.parceiroId, a);
  return m;
}
