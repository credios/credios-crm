import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

import { alertaPrincipalPorParceiro, type AlertaParceiro } from "./alertas";
import type { LinhaParceiro } from "./lista-regras";
import { saudeDoParceiro } from "./saude";

// Lista de parceiros com métricas do período (plano de 04/12/2026, 5.1). Uma
// consulta com subconsultas agregadas por parceiro — volume baixo (centenas),
// índice leads(parceiro_id, created_at) da 0062. Filtros finos e ordenação
// acontecem em memória (src/lib/parceiros/lista-regras.ts).

type Row = {
  id: string;
  nome: string;
  empresa: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  status: string;
  whatsapp: string | null;
  email: string | null;
  cpf_cnpj: string | null;
  consultor_id: string | null;
  consultor_nome: string | null;
  produtos_habilitados: string[];
  produtos_contratados: string[];
  portal_acesso: string;
  tem_senha: boolean;
  convite_expira_em: Date | null;
  ultimo_login_em: Date | null;
  tem_pendente: boolean;
  pendente_desde: Date | null;
  falta_credios: boolean;
  tem_vigente: boolean;
  ultimo_contato: Date | null;
  created_at: Date;
  ativo_em: Date | null;
  leads_periodo: number;
  fechados_periodo: number;
  em_andamento: number;
  leads_180: number;
  fechados_180: number;
  ultima_indicacao: Date | null;
  valor_liberado_periodo: string | null;
  comissao_a_pagar: string | null;
  comissao_paga_periodo: string | null;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export async function listarParceirosComMetricas(input: {
  /** null = todos (admin/gerente); id = só a carteira dessa pessoa. */
  escopoUserId: string | null;
  de: Date;
  ate: Date;
  verValores: boolean;
  /** "Precisa de você" já calculado pela página (o mais urgente vira a coluna). */
  alertas: AlertaParceiro[];
}): Promise<LinhaParceiro[]> {
  const { escopoUserId, de, ate, verValores } = input;
  // Datas como TEXTO com cast: Date dentro de sql`` não é serializado pelo
  // driver postgres e derruba a consulta inteira (armadilha já vista aqui).
  const deIso = de.toISOString();
  const ateIso = ate.toISOString();
  const deData = deIso.slice(0, 10);
  const ateData = ateIso.slice(0, 10);

  const rows = await db.execute<Row>(sql`
      SELECT
        p.id, p.nome, p.empresa, p.segmento, p.cidade, p.estado, p.status,
        p.whatsapp, p.email, p.cpf_cnpj, p.consultor_id, u.nome AS consultor_nome,
        p.produtos_habilitados, p.produtos_contratados, p.portal_acesso,
        (pu.senha_hash IS NOT NULL) AS tem_senha,
        pu.convite_expira_em, pu.ultimo_login_em,
        EXISTS (SELECT 1 FROM public.parceiro_contratos c
                WHERE c.parceiro_id = p.id AND c.status IN ('enviado', 'visualizado')) AS tem_pendente,
        (SELECT min(c.created_at) FROM public.parceiro_contratos c
                WHERE c.parceiro_id = p.id AND c.status IN ('enviado', 'visualizado')) AS pendente_desde,
        EXISTS (SELECT 1 FROM public.parceiro_contratos c
                WHERE c.parceiro_id = p.id AND c.status = 'assinado_parceiro') AS falta_credios,
        EXISTS (SELECT 1 FROM public.parceiro_contratos c
                WHERE c.parceiro_id = p.id AND c.status IN ('assinado_parceiro', 'concluido')) AS tem_vigente,
        p.ultimo_contato, p.created_at, p.ativo_em,
        coalesce(m.leads_periodo, 0)::int AS leads_periodo,
        coalesce(m.fechados_periodo, 0)::int AS fechados_periodo,
        coalesce(m.em_andamento, 0)::int AS em_andamento,
        coalesce(m.leads_180, 0)::int AS leads_180,
        coalesce(m.fechados_180, 0)::int AS fechados_180,
        m.ultima_indicacao,
        ${verValores ? sql`m.valor_liberado_periodo` : sql`NULL`} AS valor_liberado_periodo,
        ${verValores ? sql`cm.a_pagar` : sql`NULL`} AS comissao_a_pagar,
        ${verValores ? sql`cm.paga_periodo` : sql`NULL`} AS comissao_paga_periodo
      FROM public.parceiros p
      LEFT JOIN public.users u ON u.id = p.consultor_id
      LEFT JOIN public.parceiro_usuarios pu ON pu.parceiro_id = p.id
      LEFT JOIN LATERAL (
        SELECT
          count(*) FILTER (WHERE l.created_at BETWEEN ${deIso}::timestamptz AND ${ateIso}::timestamptz) AS leads_periodo,
          count(*) FILTER (WHERE l.status = 'fechado'
                           AND l.data_fechamento BETWEEN ${deData}::date AND ${ateData}::date) AS fechados_periodo,
          count(*) FILTER (WHERE l.status NOT IN ('fechado', 'perdido', 'desqualificado')) AS em_andamento,
          count(*) FILTER (WHERE l.created_at > now() - interval '180 days') AS leads_180,
          count(*) FILTER (WHERE l.created_at > now() - interval '180 days' AND l.status = 'fechado') AS fechados_180,
          max(l.created_at) AS ultima_indicacao,
          sum(l.valor_liberado_centavos) FILTER (WHERE l.status = 'fechado'
                           AND l.data_fechamento BETWEEN ${deData}::date AND ${ateData}::date) AS valor_liberado_periodo
        FROM public.leads l
        WHERE l.parceiro_id = p.id
      ) m ON true
      LEFT JOIN LATERAL (
        SELECT
          sum(pc.valor_centavos) FILTER (WHERE pc.status IN ('prevista', 'a_pagar')) AS a_pagar,
          sum(pc.valor_centavos) FILTER (WHERE pc.status = 'paga'
                           AND pc.pago_em BETWEEN ${deData}::date AND ${ateData}::date) AS paga_periodo
        FROM public.parceiro_comissoes pc
        WHERE pc.parceiro_id = p.id
      ) cm ON true
      WHERE (${escopoUserId}::uuid IS NULL OR p.consultor_id = ${escopoUserId}::uuid)
      ORDER BY p.created_at DESC
    `);

  const alertaPor = alertaPrincipalPorParceiro(input.alertas);
  const agora = Date.now();
  return [...rows].map((r) => ({
    id: r.id,
    nome: r.nome,
    empresa: r.empresa,
    segmento: r.segmento,
    cidade: r.cidade,
    estado: r.estado,
    status: r.status,
    whatsapp: r.whatsapp,
    email: r.email,
    cpfCnpj: r.cpf_cnpj,
    consultorId: r.consultor_id,
    consultorNome: r.consultor_nome,
    produtosHabilitados: r.produtos_habilitados ?? [],
    produtosContratados: r.produtos_contratados ?? [],
    portalAcesso: r.portal_acesso,
    temSenha: Boolean(r.tem_senha),
    conviteExpiraEm: iso(r.convite_expira_em),
    ultimoLoginEm: iso(r.ultimo_login_em),
    temPendente: Boolean(r.tem_pendente),
    faltaCredios: Boolean(r.falta_credios),
    temVigente: Boolean(r.tem_vigente),
    diasPendente: r.pendente_desde
      ? Math.floor((agora - new Date(r.pendente_desde).getTime()) / 86_400_000)
      : null,
    ultimoContato: iso(r.ultimo_contato),
    createdAt: iso(r.created_at)!,
    ativoEm: iso(r.ativo_em),
    leadsPeriodo: Number(r.leads_periodo),
    fechadosPeriodo: Number(r.fechados_periodo),
    emAndamento: Number(r.em_andamento),
    leads180: Number(r.leads_180),
    fechados180: Number(r.fechados_180),
    ultimaIndicacao: iso(r.ultima_indicacao),
    valorLiberadoPeriodo: r.valor_liberado_periodo == null ? (verValores ? 0 : null) : Number(r.valor_liberado_periodo),
    comissaoAPagar: r.comissao_a_pagar == null ? (verValores ? 0 : null) : Number(r.comissao_a_pagar),
    comissaoPagaPeriodo:
      r.comissao_paga_periodo == null ? (verValores ? 0 : null) : Number(r.comissao_paga_periodo),
    saude: saudeDoParceiro({ status: r.status, ativoEm: r.ativo_em, ultimaIndicacao: r.ultima_indicacao }),
    alerta: alertaPor.get(r.id)?.rotulo ?? null,
  }));
}
