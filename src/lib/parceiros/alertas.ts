import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/lib/db";
import { formatBrlInteiro } from "@/lib/formatters/currency";
import { formatPhoneNacional } from "@/lib/formatters/phone";

// "Precisa de você": os sinais que pedem ação no módulo de parceiros (plano de
// 04/12/2026, 5.5). Uma consulta só, por escopo: a carteira de quem está
// logado, ou todos (admin/gerente). Alertas financeiros e de contra-assinatura
// só para o admin. Ficam no módulo Parceiros — a Minha Mesa não recebe isso.
//
// Desde 28/12/2026: conversa da Heloísa esperando a equipe, volume de quem está
// em CPF e comissão que não nasceu porque o contrato não se lê.

export type TipoAlerta =
  | "heloisa_com_equipe"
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
  | "comissao_a_conferir"
  | "volume_cpf"
  | "pix_ausente";

export const ALERTA_ROTULO: Record<TipoAlerta, string> = {
  heloisa_com_equipe: "Responder no WhatsApp",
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
  comissao_a_conferir: "Comissão a conferir",
  volume_cpf: "Volume alto no CPF",
  pix_ausente: "Comissão a pagar sem chave PIX",
};

/** Ordem de urgência (menor = mais urgente). */
const PRIORIDADE: Record<TipoAlerta, number> = {
  falta_credios: 1,
  comissao_vencendo: 2,
  comissao_a_conferir: 3,
  heloisa_com_equipe: 4,
  indicacao_sem_atendimento: 5,
  triagem: 6,
  sem_responsavel_valido: 7,
  sem_primeiro_contato: 8,
  pix_ausente: 9,
  contrato_parado: 10,
  convite_nao_aceito: 11,
  prospect_parado: 12,
  volume_cpf: 13,
  ativo_sem_indicacao: 14,
  esfriando: 15,
};

export type AlertaParceiro = {
  /** Null = conversa de quem ainda não tem cadastro (só o admin recebe). */
  parceiroId: string | null;
  nome: string;
  tipo: TipoAlerta;
  rotulo: string;
  /** Onde se resolve: a ficha ou, sem cadastro, a conversa na caixa de entrada. */
  href: string;
};

export type EscopoAlertas = { todos: true; admin: boolean } | { todos: false; userId: string };

type Linha = {
  parceiro_id: string | null;
  nome: string | null;
  tipo: TipoAlerta;
  /** Soma em centavos (só o volume em CPF, e só para o admin). */
  valor: string | number | null;
  /** Conversa sem cadastro: telefone e chave na caixa de entrada. */
  telefone: string | null;
  chave: string | null;
};

/** Na carteira de alguém, todo alerta é de um parceiro com cadastro. */
export async function alertasDeParceiros(
  escopo: Extract<EscopoAlertas, { todos: false }>,
): Promise<(AlertaParceiro & { parceiroId: string })[]>;
export async function alertasDeParceiros(escopo: EscopoAlertas): Promise<AlertaParceiro[]>;
export async function alertasDeParceiros(escopo: EscopoAlertas): Promise<AlertaParceiro[]> {
  const todos = escopo.todos;
  const admin = escopo.todos ? escopo.admin : false;
  const userId = escopo.todos ? null : escopo.userId;

  const rows = await db.execute<Linha>(sql`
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
    ),
    -- Conversas que a Heloísa passou para a equipe e ninguém respondeu: nem por
    -- um número da Credios (mensagem automática não conta), nem com um contato
    -- registrado na ficha ou "Marcar como resolvida" na caixa de entrada.
    esperando AS (
      SELECT c.id, c.parceiro_id, c.telefone, c.chave, c.dados ->> 'nome' AS nome
      FROM public.parceiro_conversas c
      WHERE c.situacao = 'humano' AND c.humano_desde IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.whatsapp_avulsas a
          WHERE a.chave = c.chave AND a.direcao = 'enviada' AND NOT a.automatica
            AND coalesce(a.entrega, '') <> 'failed' AND a.criado_em > c.humano_desde)
        AND NOT EXISTS (
          SELECT 1 FROM public.leads l JOIN public.interacoes i ON i.lead_id = l.id
          WHERE l.whatsapp IS NOT NULL AND public.wa_chave(l.whatsapp) = c.chave
            AND i.tipo = 'whatsapp_enviado' AND i.autor_id IS NOT NULL
            AND i.criado_em > c.humano_desde)
        AND NOT EXISTS (
          SELECT 1 FROM public.whatsapp_conversas w
          WHERE w.numero = 'principal' AND w.chave = c.chave
            AND greatest(w.resolvida_em, w.arquivada_em) > c.humano_desde)
    )
    SELECT p.id AS parceiro_id, p.nome, 'triagem'::text AS tipo,
           NULL::bigint AS valor, NULL::text AS telefone, NULL::text AS chave
      FROM p WHERE ${todos} AND p.status = 'novo' AND p.consultor_id IS NULL
    UNION ALL
    SELECT p.id, p.nome, 'sem_responsavel_valido', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN public.users u ON u.id = p.consultor_id
      WHERE ${todos} AND p.status NOT IN ('perdido', 'encerrado')
        AND (u.ativo = false OR (u.perfil NOT IN ('admin', 'gerente') AND u.modulo_parceiros = false)
             OR u.perfil = 'marketing')
    UNION ALL
    SELECT p.id, p.nome, 'sem_primeiro_contato', NULL::bigint, NULL::text, NULL::text
      FROM p WHERE p.consultor_id IS NOT NULL AND p.status = 'novo'
        AND p.ultimo_contato IS NULL AND p.atribuido_em < now() - interval '24 hours'
    UNION ALL
    SELECT p.id, p.nome, 'prospect_parado', NULL::bigint, NULL::text, NULL::text
      FROM p WHERE p.status IN ('em_contato', 'reuniao', 'proposta_enviada')
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '14 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'contrato_parado', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN public.parceiro_contratos c ON c.parceiro_id = p.id
      WHERE c.status IN ('enviado', 'visualizado') AND c.created_at < now() - interval '7 days'
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '3 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'falta_credios', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN public.parceiro_contratos c ON c.parceiro_id = p.id
      WHERE ${admin} AND c.status = 'assinado_parceiro' AND c.assinado_em < now() - interval '1 day'
    UNION ALL
    SELECT p.id, p.nome, 'convite_nao_aceito', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN public.parceiro_usuarios pu ON pu.parceiro_id = p.id
      WHERE p.portal_acesso = 'convidado' AND pu.senha_hash IS NULL
        AND (pu.convite_expira_em < now() OR pu.updated_at < now() - interval '5 days')
    UNION ALL
    SELECT p.id, p.nome, 'ativo_sem_indicacao', NULL::bigint, NULL::text, NULL::text
      FROM p LEFT JOIN ult ON ult.parceiro_id = p.id
      WHERE p.status = 'ativo' AND ult.parceiro_id IS NULL
        AND coalesce(p.ativo_em, p.created_at) < now() - interval '30 days'
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '14 days'
    UNION ALL
    SELECT p.id, p.nome, 'esfriando', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN ult ON ult.parceiro_id = p.id
      WHERE p.status = 'ativo' AND ult.ultima < now() - interval '60 days'
        AND coalesce(p.ultimo_contato, p.created_at) < now() - interval '14 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'indicacao_sem_atendimento', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN public.leads l ON l.parceiro_id = p.id
      WHERE l.status = 'novo' AND l.created_at < now() - interval '24 hours'
        AND l.created_at > now() - interval '30 days'
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'comissao_vencendo', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN public.parceiro_comissoes pc ON pc.parceiro_id = p.id
      WHERE ${admin} AND pc.status = 'a_pagar' AND pc.vencimento IS NOT NULL
        AND pc.vencimento <= (now() AT TIME ZONE 'America/Sao_Paulo')::date + 3
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'pix_ausente', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN public.parceiro_comissoes pc ON pc.parceiro_id = p.id
      WHERE ${admin} AND pc.status = 'a_pagar' AND coalesce(p.pix_chave, '') = ''
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'heloisa_com_equipe', NULL::bigint, NULL::text, NULL::text
      FROM p JOIN esperando e ON e.parceiro_id = p.id
      WHERE NOT EXISTS (
        SELECT 1 FROM public.parceiro_conversas c
        WHERE c.id = e.id AND p.ultimo_contato > c.humano_desde)
    UNION ALL
    -- Quem ainda não tem cadastro só aparece para o admin, que abre a caixa.
    SELECT NULL::uuid, e.nome, 'heloisa_com_equipe', NULL::bigint, e.telefone, e.chave
      FROM esperando e WHERE ${admin} AND e.parceiro_id IS NULL
    UNION ALL
    SELECT DISTINCT p.id, p.nome, 'comissao_a_conferir', NULL::bigint, NULL::text, NULL::text
      FROM p
      JOIN public.parceiro_interacoes ev ON ev.parceiro_id = p.id
        AND ev.metadata ->> 'kind' = 'comissao_a_conferir'
      JOIN public.leads l ON l.id::text = ev.metadata ->> 'leadId'
        AND l.parceiro_id = p.id AND l.status = 'fechado'
      WHERE ${admin}
        AND NOT EXISTS (SELECT 1 FROM public.parceiro_comissoes pc WHERE pc.lead_id = l.id)
    UNION ALL
    -- A soma só sai do banco para o admin.
    SELECT p.id, p.nome, 'volume_cpf', CASE WHEN ${admin} THEN v.total END, NULL::text, NULL::text
      FROM p
      JOIN public.parceiros_config cfg ON cfg.id = 1 AND cfg.limite_volume_cpf_centavos IS NOT NULL
      JOIN LATERAL (
        SELECT sum(l.valor_liberado_centavos)::bigint AS total
        FROM public.leads l
        WHERE l.parceiro_id = p.id AND l.status = 'fechado'
          AND l.data_fechamento > (now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '12 months'
      ) v ON v.total > cfg.limite_volume_cpf_centavos
      WHERE p.status NOT IN ('perdido', 'encerrado')
        AND length(regexp_replace(coalesce(p.cpf_cnpj, ''), '[^0-9A-Za-z]', '', 'g')) = 11
  `);

  return [...rows]
    .map((r) => ({
      parceiroId: r.parceiro_id,
      nome: r.nome?.trim() || formatPhoneNacional(r.telefone) || "Contato do WhatsApp",
      tipo: r.tipo,
      rotulo: rotuloDoAlerta(r),
      href: r.parceiro_id ? `/parceiros/${r.parceiro_id}` : `/admin/whatsapp?c=${r.chave}`,
    }))
    .sort((a, b) => PRIORIDADE[a.tipo] - PRIORIDADE[b.tipo] || a.nome.localeCompare(b.nome, "pt-BR"));
}

function rotuloDoAlerta(r: Linha): string {
  if (r.tipo === "volume_cpf" && r.valor != null) {
    return `${formatBrlInteiro(Number(r.valor))} em 12 meses no CPF`;
  }
  return ALERTA_ROTULO[r.tipo] ?? r.tipo;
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
  for (const a of alertas) {
    if (a.parceiroId && !m.has(a.parceiroId)) m.set(a.parceiroId, a);
  }
  return m;
}
