// Quem entra na conversa de parceiros. Pura: o serviço busca os fatos e grava o
// que sair daqui. Na dúvida, "nao_e_parceiro": a mensagem segue o atendimento
// de cliente, que é o de sempre.

import { ehCortesia } from "@/lib/whatsapp/guardas";

import {
  escolherAssunto,
  falaDoProprioCredito,
  intencaoDeParceria,
  mencionaCredito,
  pedeCreditoProprio,
  pediuExclusao,
  pediuParada,
  pediuParaRetomar,
} from "./intencao";
import type { EtapaConversa, SituacaoConversa } from "./etapas";
import type { Controle } from "./tipos";

const DIA = 24 * 60 * 60 * 1000;

/** Conversa de parceiro parada há mais que isso não segura quem virou cliente. */
const RECENTE_MS = 7 * DIA;

/**
 * Com a equipe avisada e sem resposta dela, a Heloísa volta a atender quem
 * escrever depois de 3 dias. A promessa é de 1 dia útil: 3 dias corridos cobrem
 * o fim de semana inteiro, e depois disso o silêncio é pior que o robô.
 */
export const HUMANO_SEM_RESPOSTA_MS = 3 * DIA;

/**
 * Com alguém da equipe conversando, 7 dias sem mensagem dela. É o mesmo prazo
 * em que a resposta automática a número sem cadastro volta (inbox/regras.ts).
 */
export const HUMANO_EM_CONVERSA_MS = 7 * DIA;

/** Motivo gravado quando a equipe responde pela caixa de entrada. */
export const EQUIPE_ASSUMIU = "A equipe assumiu a conversa";

export function humanoVenceu(p: { desde: Date | null; motivo: string | null; agora: Date }): boolean {
  if (!p.desde) return true;
  const prazo = p.motivo === EQUIPE_ASSUMIU ? HUMANO_EM_CONVERSA_MS : HUMANO_SEM_RESPOSTA_MS;
  return p.agora.getTime() - p.desde.getTime() > prazo;
}

export type ConversaNaEntrada = {
  etapa: EtapaConversa;
  situacao: SituacaoConversa;
  controle: Controle;
  humanoDesde: Date | null;
  humanoMotivo: string | null;
  ultimaAtividadeEm: Date | null;
};

export type FatosDaEntrada = {
  /** O que a pessoa escreveu, ou a legenda do arquivo. */
  texto: string;
  /** Veio foto, PDF ou vídeo. */
  temArquivo?: boolean;
  conversa: ConversaNaEntrada | null;
  /** Pedido de crédito em andamento neste telefone. */
  leadAtivo: { criadoEm: Date } | null;
  /** O telefone está em `parceiros`. */
  temCadastro: boolean;
  bloqueado: boolean;
  agora: Date;
};

export type DecisaoDeEntrada =
  | {
      tipo: "nao_e_parceiro";
      /** Respondeu à pergunta: o assunto é o crédito. As mensagens que ficaram aqui voltam com esta. */
      escolheuCredito?: true;
      /** "Os dois": o crédito segue, e a equipe fica sabendo da parceria. */
      tambemParceria?: true;
    }
  | {
      tipo: "guardar";
      /** Voltou a escrever depois do "pare": a equipe precisa saber. */
      avisarVolta?: true;
    }
  | {
      tipo: "responder";
      /** Etapa em que a conversa (re)começa; sem isto, continua onde está. */
      etapa?: EtapaConversa;
      escolheuParceria?: true;
      /** Estava parada, com a equipe ou encerrada: volta a ser ativa. */
      reabrir?: true;
      /** Ela mesma pediu para voltar a receber mensagens. */
      desbloquear?: true;
    };

const SEGUE_COMO_CLIENTE: DecisaoDeEntrada = { tipo: "nao_e_parceiro" };

export function decidirEntrada(f: FatosDaEntrada): DecisaoDeEntrada {
  const { texto, conversa: c } = f;
  // "Pare" dito aqui: silêncio, e a equipe sabe se a pessoa voltar. Só um pedido
  // claro dela mesma ("quero continuar o cadastro") reabre. Bloqueio que veio de
  // outro lugar (atendimento de cliente, ficha) não se desfaz por aqui.
  if (c?.situacao === "parou" && !f.leadAtivo) {
    if (c.controle.parouAqui && pediuParaRetomar(texto)) {
      return { tipo: "responder", reabrir: true, desbloquear: true };
    }
    return pediuParada(texto) || ehCortesia(texto)
      ? { tipo: "guardar" }
      : { tipo: "guardar", avisarVolta: true };
  }
  if (f.bloqueado) return SEGUE_COMO_CLIENTE;
  return f.leadAtivo ? comPedidoEmAndamento(f, f.leadAtivo) : semPedidoEmAndamento(f);
}

const estaAberta = (c: ConversaNaEntrada | null): c is ConversaNaEntrada =>
  !!c && (c.situacao === "ativa" || c.situacao === "humano") && c.controle.assunto !== "credito";

const ehRecente = (c: ConversaNaEntrada | null, agora: Date): boolean =>
  !!c?.ultimaAtividadeEm && agora.getTime() - c.ultimaAtividadeEm.getTime() <= RECENTE_MS;

/** Cliente em atendimento: só sai dele quem fala de parceria com clareza. */
function comPedidoEmAndamento(f: FatosDaEntrada, lead: { criadoEm: Date }): DecisaoDeEntrada {
  const { texto, conversa: c, agora } = f;
  const viva = estaAberta(c) && ehRecente(c, agora);
  if (viva && c.etapa === "identificacao" && c.controle.perguntouAssunto) return respostaAoAssunto(texto, true);

  // Documento e assunto de crédito são do pedido, mesmo no meio do cadastro de parceiro.
  if (f.temArquivo || falaDoProprioCredito(texto)) return SEGUE_COMO_CLIENTE;

  // As mensagens que chegam antes da nossa pergunta fazem parte do mesmo lote.
  if (viva && c.etapa === "identificacao" && c.situacao === "ativa") return { tipo: "responder" };
  // Escolheu falar de parceria. Simulou depois disso? Voltou a ser cliente.
  if (viva && c.controle.assunto === "parceiro" && lead.criadoEm <= c.ultimaAtividadeEm!) {
    return comAEquipeOuNao(c, texto, agora);
  }
  if (intencaoDeParceria(texto) !== "claro") return SEGUE_COMO_CLIENTE;
  // Já respondeu uma vez, ou já conversava sobre a parceria: não pergunta.
  if (c?.controle.perguntouAssunto || c?.controle.apresentou) {
    return {
      tipo: "responder",
      escolheuParceria: true,
      ...(c.etapa === "identificacao" ? { etapa: "apresentacao" as const } : {}),
      ...(c.situacao === "ativa" ? {} : { reabrir: true as const }),
    };
  }
  return { tipo: "responder", etapa: "identificacao", ...(c && c.situacao !== "ativa" ? { reabrir: true } : {}) };
}

function semPedidoEmAndamento(f: FatosDaEntrada): DecisaoDeEntrada {
  const { texto, conversa: c, agora } = f;
  const recente = ehRecente(c, agora);
  const intencao = intencaoDeParceria(texto);

  if (estaAberta(c) && c.etapa === "identificacao" && recente) {
    if (c.situacao === "ativa" && c.controle.perguntouAssunto && !pediuParada(texto) && !pediuExclusao(texto)) {
      return respostaAoAssunto(texto, false);
    }
    return comAEquipeOuNao(c, texto, agora);
  }
  if (estaAberta(c) && c.etapa !== "identificacao") {
    // Parada há dias, não segura quem agora fala de crédito.
    const deCliente = f.temCadastro ? pedeCreditoProprio(texto) : intencao !== "claro" && mencionaCredito(texto);
    return !recente && deCliente ? SEGUE_COMO_CLIENTE : comAEquipeOuNao(c, texto, agora);
  }
  if (c?.situacao === "concluida" && c.controle.assunto !== "credito" && recente) {
    if (ehCortesia(texto)) return { tipo: "guardar" };
    return intencao !== "claro" && mencionaCredito(texto) ? SEGUE_COMO_CLIENTE : { tipo: "responder", reabrir: true };
  }

  const reabrir = c && c.situacao !== "ativa" ? { reabrir: true as const } : {};
  if (f.temCadastro ? pedeCreditoProprio(texto) : intencao === "nada") return SEGUE_COMO_CLIENTE;
  if (!f.temCadastro && intencao === "ambiguo" && !c?.controle.apresentou) {
    // Já ouviu a pergunta há pouco e escolheu o crédito: na dúvida, continua cliente.
    return c?.controle.assunto === "credito" && recente
      ? SEGUE_COMO_CLIENTE
      : { tipo: "responder", etapa: "identificacao", ...reabrir };
  }
  return {
    tipo: "responder",
    ...(c?.etapa === "identificacao" ? { etapa: "apresentacao" as const } : {}),
    ...(c?.controle.assunto === "credito" ? { escolheuParceria: true as const } : {}),
    ...reabrir,
  };
}

/** A resposta a "é sobre um crédito para você ou sobre ser parceiro?". */
function respostaAoAssunto(texto: string, temPedido: boolean): DecisaoDeEntrada {
  const escolha = escolherAssunto(texto, temPedido);
  if (escolha === "parceiro") return { tipo: "responder", etapa: "apresentacao", escolheuParceria: true };
  return {
    tipo: "nao_e_parceiro",
    escolheuCredito: true,
    ...(escolha === "os_dois" ? { tambemParceria: true as const } : {}),
  };
}

function comAEquipeOuNao(c: ConversaNaEntrada, texto: string, agora: Date): DecisaoDeEntrada {
  if (c.situacao !== "humano") return { tipo: "responder" };
  // O "pare" e a exclusão dos dados valem também com a equipe na conversa.
  if (pediuParada(texto) || pediuExclusao(texto)) return { tipo: "responder" };
  return humanoVenceu({ desde: c.humanoDesde, motivo: c.humanoMotivo, agora })
    ? { tipo: "responder", reabrir: true }
    : { tipo: "guardar" };
}
