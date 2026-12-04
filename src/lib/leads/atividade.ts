// Fluxo da aba Atividade da ficha (plano de design, 2.4.3): três pesos.
//
//   1. anotações fixas no topo (tratadas à parte, não entram aqui);
//   2. contatos e acontecimentos da operação — marcador de 24 px, título, corpo;
//   3. eventos do sistema — uma linha de 12 px; três ou mais seguidos recolhem.
//
// A conversa da Heloísa entra como UM item ("Conversa com a Heloísa · N
// mensagens · ver"). Puro: sem banco, sem relógio (o "agora" vem de fora).

import { textoDaInteracao, type RotulosTimeline } from "@/lib/leads/timeline-texto";

export type InteracaoFluxo = {
  id: string;
  tipo: string;
  conteudo: string | null;
  metadata: unknown;
  criadoEm: string | Date;
  autorId: string | null;
  autorNome: string | null;
};

export type FiltroAtividade = "tudo" | "contatos" | "anotacoes";

/** Eventos gerados pelo sistema (peso 3). */
export const TIPOS_SISTEMA = new Set(["mudanca_status", "mudanca_atribuicao", "evento_sistema"]);

/**
 * Tipos que aparecem no fluxo. Anotação não entra: ela vive em `lead_anotacoes`
 * e fica fixa no topo (as interações antigas de tipo "anotacao" são registro de
 * bastidor da mesa e ficam de fora, como sempre ficaram).
 */
export const TIPOS_VISIVEIS = new Set([
  "ligacao",
  "whatsapp_enviado",
  "whatsapp_recebido",
  "email",
  "reuniao",
  "contato",
  "contato_banco",
  "analise_credito_solicitada",
  "vistoria_realizada",
  "documento_recebido",
  ...TIPOS_SISTEMA,
]);

/** Mensagem do canal automático (Heloísa e cliente): sem autor humano. */
export function ehMensagemDaConversa(i: { tipo: string; autorId: string | null; metadata?: unknown }): boolean {
  if (i.tipo !== "whatsapp_enviado" && i.tipo !== "whatsapp_recebido") return false;
  // Heloísa e cliente (sem autor) e a resposta da equipe pela caixa de entrada
  // do WhatsApp (com autor, mas pelo número da Credios): tudo isso é a Conversa.
  // WhatsApp registrado à mão (celular do consultor) continua na Atividade.
  return !i.autorId || (i.metadata as { canal?: unknown } | null)?.canal === "whatsapp_ia";
}

export type ItemSistema = { interacao: InteracaoFluxo; texto: string };

export type ItemFluxo =
  | { tipo: "contato"; id: string; interacao: InteracaoFluxo }
  | { tipo: "sistema"; id: string; item: ItemSistema }
  | { tipo: "sistema-grupo"; id: string; itens: ItemSistema[] }
  | { tipo: "conversa"; id: string; total: number; em: string };

export type BlocoDia = { dia: string; rotulo: string; itens: ItemFluxo[] };

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const fmtDia = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "2026-11-27" no fuso de Brasília. */
export function diaBrt(d: string | Date): string {
  return fmtDia.format(typeof d === "string" ? new Date(d) : d);
}

/** "Hoje", "Ontem", "27 nov" (com o ano quando não é o atual). */
export function rotuloDoDia(dia: string, agora: Date): string {
  const hoje = diaBrt(agora);
  if (dia === hoje) return "Hoje";
  const ontem = diaBrt(new Date(agora.getTime() - 86_400_000));
  if (dia === ontem) return "Ontem";
  const [ano, mes, d] = dia.split("-");
  const base = `${Number(d)} ${MESES[Number(mes) - 1] ?? ""}`;
  return ano === hoje.slice(0, 4) ? base : `${base} ${ano}`;
}

const tempo = (i: InteracaoFluxo) => new Date(i.criadoEm).getTime();

/** Quantos eventos do sistema seguidos recolhem num grupo. */
export const MINIMO_GRUPO_SISTEMA = 3;

/**
 * Monta o fluxo em blocos por dia, do mais recente ao mais antigo.
 * `conversa`: total de mensagens da Heloísa e data da última; vira um item só,
 * na posição da última mensagem.
 */
export function montarFluxo(
  interacoes: InteracaoFluxo[],
  opcoes: {
    rotulos: RotulosTimeline;
    agora: Date;
    conversa: { total: number; ultimaEm: string | null } | null;
    filtro: Exclude<FiltroAtividade, "anotacoes">;
  },
): BlocoDia[] {
  const { rotulos, agora, conversa, filtro } = opcoes;

  type Bruto =
    | { t: number; k: "contato"; interacao: InteracaoFluxo }
    | { t: number; k: "sistema"; item: ItemSistema }
    | { t: number; k: "conversa" };
  const brutos: Bruto[] = [];

  for (const i of interacoes) {
    if (!TIPOS_VISIVEIS.has(i.tipo)) continue;
    // As mensagens do canal entram só como o item único da conversa.
    if (ehMensagemDaConversa(i)) continue;
    if (TIPOS_SISTEMA.has(i.tipo)) {
      if (filtro === "contatos") continue;
      const texto = textoDaInteracao(i, rotulos);
      if (!texto) continue;
      brutos.push({ t: tempo(i), k: "sistema", item: { interacao: i, texto } });
    } else {
      brutos.push({ t: tempo(i), k: "contato", interacao: i });
    }
  }

  if (conversa && conversa.total > 0 && conversa.ultimaEm) {
    brutos.push({ t: new Date(conversa.ultimaEm).getTime(), k: "conversa" });
  }

  brutos.sort((a, b) => b.t - a.t);

  // Agrupa por dia e recolhe corridas de eventos do sistema.
  const blocos: BlocoDia[] = [];
  let corrida: ItemSistema[] = [];

  const fecharCorrida = (bloco: BlocoDia) => {
    if (corrida.length === 0) return;
    if (corrida.length >= MINIMO_GRUPO_SISTEMA) {
      bloco.itens.push({
        tipo: "sistema-grupo",
        id: `grupo-${corrida[0]!.interacao.id}`,
        itens: corrida,
      });
    } else {
      for (const it of corrida) {
        bloco.itens.push({ tipo: "sistema", id: it.interacao.id, item: it });
      }
    }
    corrida = [];
  };

  let atual: BlocoDia | null = null;
  for (const b of brutos) {
    const dia = diaBrt(new Date(b.t));
    if (!atual || atual.dia !== dia) {
      if (atual) fecharCorrida(atual);
      atual = { dia, rotulo: rotuloDoDia(dia, agora), itens: [] };
      blocos.push(atual);
    }
    if (b.k === "sistema") {
      corrida.push(b.item);
      continue;
    }
    fecharCorrida(atual);
    if (b.k === "contato") {
      atual.itens.push({ tipo: "contato", id: b.interacao.id, interacao: b.interacao });
    } else {
      atual.itens.push({
        tipo: "conversa",
        id: "conversa-heloisa",
        total: conversa!.total,
        em: conversa!.ultimaEm!,
      });
    }
  }
  if (atual) fecharCorrida(atual);

  return blocos;
}

/** Título do item de contato: "Ligação · atendida", "WhatsApp", "Reunião". */
export function tituloDoContato(i: { tipo: string; metadata: unknown }): string {
  const m = (i.metadata ?? {}) as { atendida?: unknown; atendeu?: unknown };
  const base: Record<string, string> = {
    ligacao: "Ligação",
    whatsapp_enviado: "WhatsApp",
    whatsapp_recebido: "WhatsApp",
    email: "E-mail",
    reuniao: "Reunião",
    contato: "Contato",
    contato_banco: "Contato com o banco",
    analise_credito_solicitada: "Análise de crédito solicitada",
    vistoria_realizada: "Vistoria realizada",
    documento_recebido: "Documento recebido",
  };
  const nome = base[i.tipo] ?? i.tipo;
  if (i.tipo !== "ligacao") return nome;
  const atendida = m.atendida ?? m.atendeu;
  if (atendida === true || atendida === "true") return `${nome} · atendida`;
  if (atendida === false || atendida === "false") return `${nome} · não atendida`;
  return nome;
}

/** Canal escolhido no compositor → tipo de interação que a API aceita (decisão 21). */
export type CanalContato = "whatsapp" | "ligacao" | "reuniao" | "outro";

export function tipoDoCanal(canal: CanalContato): "whatsapp_recebido" | "ligacao" | "reuniao" | "contato" {
  switch (canal) {
    case "whatsapp":
      return "whatsapp_recebido"; // convenção histórica do CRM
    case "ligacao":
      return "ligacao";
    case "reuniao":
      return "reuniao";
    default:
      return "contato";
  }
}

/** Título e corpo de uma anotação: sem título, a primeira linha faz o papel dele. */
export function tituloECorpoDaAnotacao(a: { titulo: string | null; conteudo: string }): {
  titulo: string;
  corpo: string;
} {
  const titulo = a.titulo?.trim();
  if (titulo) return { titulo, corpo: a.conteudo.trim() };
  const [primeira = "", ...resto] = a.conteudo.trim().split(/\r?\n/);
  return { titulo: primeira.trim(), corpo: resto.join("\n").trim() };
}
