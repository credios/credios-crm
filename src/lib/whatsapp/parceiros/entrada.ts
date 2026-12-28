// Quem entra na conversa de parceiros. Pura: o serviço busca os fatos e grava o
// que sair daqui. Na dúvida, "nao_e_parceiro": a mensagem segue o atendimento
// de cliente, que é o de sempre.

import { ehCortesia, ehPedidoDeParada } from "@/lib/whatsapp/guardas";

import { escolheuParceria, intencaoDeParceria, pediuParaRetomar } from "./intencao";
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
  texto: string;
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
      /** Respondeu que é sobre o crédito: guarda, para não perguntar de novo. */
      escolheuCredito?: true;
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
  const { texto, conversa: c, agora } = f;
  const explicita = intencaoDeParceria(texto);
  const aberta = !!c && (c.situacao === "ativa" || c.situacao === "humano") && c.controle.assunto !== "credito";
  const recente = !!c?.ultimaAtividadeEm && agora.getTime() - c.ultimaAtividadeEm.getTime() <= RECENTE_MS;

  // "Pare" dito aqui: silêncio, e a equipe sabe se a pessoa voltar. Só um pedido
  // claro dela mesma ("quero continuar o cadastro") reabre. Bloqueio que veio de
  // outro lugar (atendimento de cliente, ficha) não se desfaz por aqui.
  if (c?.situacao === "parou" && !f.leadAtivo) {
    if (c.controle.parouAqui && pediuParaRetomar(texto)) {
      return { tipo: "responder", reabrir: true, desbloquear: true };
    }
    return ehPedidoDeParada(texto) || ehCortesia(texto)
      ? { tipo: "guardar" }
      : { tipo: "guardar", avisarVolta: true };
  }
  if (f.bloqueado) return SEGUE_COMO_CLIENTE;

  if (f.leadAtivo) {
    if (c?.etapa === "identificacao" && aberta) {
      // As mensagens que chegam antes da nossa pergunta fazem parte do mesmo lote.
      if (!c.controle.perguntouAssunto) return { tipo: "responder" };
      return escolheuParceria(texto) || explicita
        ? { tipo: "responder", etapa: "apresentacao", escolheuParceria: true }
        : { tipo: "nao_e_parceiro", escolheuCredito: true };
    }
    // Escolheu falar de parceria e a conversa está viva. Simulou depois disso?
    // Voltou a ser cliente.
    const emParceria =
      aberta &&
      recente &&
      c!.controle.assunto === "parceiro" &&
      f.leadAtivo.criadoEm.getTime() <= c!.ultimaAtividadeEm!.getTime();
    if (emParceria) return comAEquipeOuNao(c!, texto, agora);
    if (!explicita) return SEGUE_COMO_CLIENTE;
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

  const semPergunta = c?.etapa === "identificacao" ? { etapa: "apresentacao" as const } : {};
  if (aberta) {
    const d = comAEquipeOuNao(c, texto, agora);
    return d.tipo === "responder" ? { ...d, ...semPergunta } : d;
  }
  if (c?.situacao === "concluida" && recente) {
    return ehCortesia(texto) ? { tipo: "guardar" } : { tipo: "responder", reabrir: true };
  }
  if (!f.temCadastro && !explicita) return SEGUE_COMO_CLIENTE;
  return {
    tipo: "responder",
    ...semPergunta,
    ...(c?.controle.assunto === "credito" ? { escolheuParceria: true as const } : {}),
    ...(c && c.situacao !== "ativa" ? { reabrir: true as const } : {}),
  };
}

function comAEquipeOuNao(c: ConversaNaEntrada, texto: string, agora: Date): DecisaoDeEntrada {
  if (c.situacao !== "humano") return { tipo: "responder" };
  // O "pare" vale também com a equipe na conversa.
  if (ehPedidoDeParada(texto)) return { tipo: "responder" };
  return humanoVenceu({ desde: c.humanoDesde, motivo: c.humanoMotivo, agora })
    ? { tipo: "responder", reabrir: true }
    : { tipo: "guardar" };
}
