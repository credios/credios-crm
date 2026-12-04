/**
 * Regras puras da lista de parceiros (plano de 04/12/2026, 5.1): filtros de
 * produto, contrato, portal e indicações, e a ordenação. Sem banco —
 * tests/parceiros-lista.test.ts.
 */

export type SituacaoContrato =
  | "sem_contrato"
  | "aguardando_parceiro"
  | "falta_credios"
  | "concluido"
  | "produto_pendente";

export const SITUACAO_CONTRATO_ROTULO: Record<SituacaoContrato, string> = {
  sem_contrato: "Sem contrato",
  aguardando_parceiro: "Aguardando o parceiro",
  falta_credios: "Falta a Credios assinar",
  concluido: "Assinado",
  produto_pendente: "Produto sem contrato",
};

export type SituacaoPortal =
  | "sem_acesso"
  | "convite_pendente"
  | "convite_vencido"
  | "nunca_entrou"
  | "ativo"
  | "suspenso";

export const SITUACAO_PORTAL_ROTULO: Record<SituacaoPortal, string> = {
  sem_acesso: "Sem acesso",
  convite_pendente: "Convite enviado",
  convite_vencido: "Convite vencido",
  nunca_entrou: "Nunca entrou",
  ativo: "Usa o portal",
  suspenso: "Suspenso",
};

export type LinhaParceiro = {
  id: string;
  nome: string;
  empresa: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  status: string;
  whatsapp: string | null;
  email: string | null;
  cpfCnpj: string | null;
  consultorId: string | null;
  consultorNome: string | null;
  produtosHabilitados: string[];
  produtosContratados: string[];
  portalAcesso: string;
  temSenha: boolean;
  conviteExpiraEm: string | null;
  ultimoLoginEm: string | null;
  /** Contrato pendente (enviado/visualizado). */
  temPendente: boolean;
  /** Assinado pelo parceiro e sem a contra-assinatura da Credios. */
  faltaCredios: boolean;
  /** Algum contrato assinado (vigente). */
  temVigente: boolean;
  /** Dias desde que o contrato pendente foi emitido. */
  diasPendente: number | null;
  ultimoContato: string | null;
  createdAt: string;
  ativoEm: string | null;
  // Métricas
  leadsPeriodo: number;
  fechadosPeriodo: number;
  emAndamento: number;
  /** Indicações dos últimos 180 dias e quantas fecharam (conversão). */
  leads180: number;
  fechados180: number;
  ultimaIndicacao: string | null;
  /** Admin: valor liberado no período e comissões (centavos). */
  valorLiberadoPeriodo: number | null;
  comissaoAPagar: number | null;
  comissaoPagaPeriodo: number | null;
  saude: string | null;
  alerta: string | null;
};

export function situacaoContrato(l: Pick<
  LinhaParceiro,
  "temPendente" | "faltaCredios" | "temVigente" | "produtosHabilitados" | "produtosContratados"
>): SituacaoContrato {
  if (l.faltaCredios) return "falta_credios";
  if (!l.temVigente) return l.temPendente ? "aguardando_parceiro" : "sem_contrato";
  const faltando = l.produtosHabilitados.some(
    (p) => (p === "CGI" || p === "CONDOMINIO") && !l.produtosContratados.includes(p),
  );
  if (faltando) return "produto_pendente";
  if (l.temPendente) return "aguardando_parceiro";
  return "concluido";
}

export function situacaoPortal(
  l: Pick<LinhaParceiro, "portalAcesso" | "temSenha" | "conviteExpiraEm" | "ultimoLoginEm">,
  agora = new Date(),
): SituacaoPortal {
  if (l.portalAcesso === "suspenso") return "suspenso";
  if (l.portalAcesso === "sem_acesso") return "sem_acesso";
  if (!l.temSenha) {
    return l.conviteExpiraEm && new Date(l.conviteExpiraEm) < agora
      ? "convite_vencido"
      : "convite_pendente";
  }
  return l.ultimoLoginEm ? "ativo" : "nunca_entrou";
}

/** Conversão: fechadas ÷ indicadas nos últimos 180 dias (null sem base). */
export function conversao(l: Pick<LinhaParceiro, "leads180" | "fechados180">): number | null {
  return l.leads180 > 0 ? l.fechados180 / l.leads180 : null;
}

export type FiltrosExtras = {
  produto?: "CGI" | "CONDOMINIO" | "ambos" | null;
  contrato?: SituacaoContrato | null;
  portal?: SituacaoPortal | null;
  /** "sim" = indicou no período; "nao" = não indicou. */
  indicou?: "sim" | "nao" | null;
  uf?: string | null;
};

export function passaNosFiltros(l: LinhaParceiro, f: FiltrosExtras, agora = new Date()): boolean {
  if (f.produto === "ambos") {
    if (!(l.produtosHabilitados.includes("CGI") && l.produtosHabilitados.includes("CONDOMINIO")))
      return false;
  } else if (f.produto && !l.produtosHabilitados.includes(f.produto)) return false;
  if (f.contrato && situacaoContrato(l) !== f.contrato) return false;
  if (f.portal && situacaoPortal(l, agora) !== f.portal) return false;
  if (f.indicou === "sim" && l.leadsPeriodo === 0) return false;
  if (f.indicou === "nao" && l.leadsPeriodo > 0) return false;
  if (f.uf && (l.estado ?? "").toUpperCase() !== f.uf.toUpperCase()) return false;
  return true;
}

export const ORDENS = [
  "recentes",
  "nome",
  "leads",
  "fechados",
  "conversao",
  "sem_indicar",
  "ultimo_contato",
  "liberado",
] as const;
export type Ordem = (typeof ORDENS)[number];

export const ORDEM_ROTULO: Record<Ordem, string> = {
  recentes: "Mais recentes",
  nome: "Nome",
  leads: "Mais indicações no período",
  fechados: "Mais fechados no período",
  conversao: "Maior conversão",
  sem_indicar: "Há mais tempo sem indicar",
  ultimo_contato: "Contato mais antigo",
  liberado: "Maior valor liberado",
};

const ts = (d: string | null) => (d ? new Date(d).getTime() : 0);

export function ordenarLinhas(linhas: LinhaParceiro[], ordem: Ordem): LinhaParceiro[] {
  const c = [...linhas];
  const por = (f: (l: LinhaParceiro) => number, desc = true) =>
    c.sort((a, b) => (desc ? f(b) - f(a) : f(a) - f(b)) || a.nome.localeCompare(b.nome, "pt-BR"));
  switch (ordem) {
    case "nome":
      return c.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    case "leads":
      return por((l) => l.leadsPeriodo);
    case "fechados":
      return por((l) => l.fechadosPeriodo);
    case "conversao":
      return por((l) => conversao(l) ?? -1);
    case "sem_indicar":
      // Nunca indicou vem primeiro; depois, a última indicação mais antiga.
      return por((l) => (l.ultimaIndicacao ? ts(l.ultimaIndicacao) : -Infinity), false);
    case "ultimo_contato":
      return por((l) => (l.ultimoContato ? ts(l.ultimoContato) : -Infinity), false);
    case "liberado":
      return por((l) => l.valorLiberadoPeriodo ?? 0);
    case "recentes":
    default:
      return por((l) => ts(l.createdAt));
  }
}

export function lerOrdem(v: string | null | undefined): Ordem {
  return (ORDENS as readonly string[]).includes(v ?? "") ? (v as Ordem) : "recentes";
}
