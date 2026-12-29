import "server-only";

import { gerarJson, type Mensagem } from "@/lib/ia/conversa";
import { semAnuncioDoAudio } from "@/lib/whatsapp/audios/regras";
import { aparar, quaseIgual } from "@/lib/whatsapp/guardas";
import { CORRECAO_ACHOU_CARO, excessoNaResposta, soAchouCaro, type Momento } from "@/lib/whatsapp/momento";

import { PROMPT_ASSISTENTE, SCHEMA_ASSISTENTE } from "./prompt";
import {
  DESPEDE,
  limparEscrita,
  MOTIVOS_DA_IA,
  problemaNoTexto,
  type MotivoDaIA,
  type NumerosPermitidos,
  type Promessa,
} from "./regras";

export type Turno = {
  resposta: string;
  documentos: "nao" | "link" | "lista";
  simularCreditoReais: number | null;
  naoDeclaraIr: boolean;
  /** Contato do cônjuge que ele escreveu agora, como a IA leu ("" = nada). */
  contatoConjuge: { telefone: string; email: string };
  /** Documentos em falta que não entram na lista desta vez (nomes do contexto). */
  foraDaLista: string[];
  /** A pergunta que só o consultor responde. A conversa segue. */
  emAberto: string;
  /** Mandar o áudio que explica a Credios depois da resposta. */
  audio: boolean;
  silenciar: boolean;
  parar: MotivoDaIA | null;
  nota: string;
};

const umaLinha = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 300) : "");

function lerTurno(json: string): Turno {
  const inicio = json.indexOf("{");
  const fim = json.lastIndexOf("}");
  const o = JSON.parse(json.slice(inicio, fim + 1)) as Record<string, unknown>;
  const parar = MOTIVOS_DA_IA.find((m) => m === o.parar) ?? null;
  const credito = Number(o.simular_credito_reais);
  return {
    // O áudio aparece na conversa como "[Áudio enviado…]": ela não escreve isso.
    resposta: typeof o.resposta === "string" ? limparEscrita(o.resposta.replace(/\[\s*áudio[^\]]*\]/gi, "")) : "",
    documentos: o.documentos === "link" || o.documentos === "lista" ? o.documentos : "nao",
    simularCreditoReais: Number.isFinite(credito) && credito > 0 ? credito : null,
    naoDeclaraIr: o.nao_declara_ir === true,
    contatoConjuge: { telefone: umaLinha(o.conjuge_telefone), email: umaLinha(o.conjuge_email) },
    foraDaLista: Array.isArray(o.fora_da_lista) ? o.fora_da_lista.filter((x) => typeof x === "string") : [],
    emAberto: parar ? "" : umaLinha(o.em_aberto),
    audio: !parar && o.audio === true,
    silenciar: o.silenciar === true,
    parar,
    nota: umaLinha(o.nota),
  };
}

/** A resposta não passou na conferência nem na segunda tentativa. */
export class TextoRecusado extends Error {}

export type PedidoDeTurno = {
  contexto: string;
  mensagens: Mensagem[];
  permitidos: NumerosPermitidos;
  primeiroNome: string;
  /** A última mensagem que saiu deste número. */
  anterior: string | null;
  /** O que falta contar da Credios antes de pedir documentos, dado o texto desta resposta. */
  faltaAntesDoLink?: (resposta: string) => string[];
  /** O cliente pediu para seguir: o link não espera a conversa toda. */
  pediuDocumentos?: boolean;
  /** A documentação ficou completa agora: ele conta o que acontece. */
  completou?: boolean;
  momento: Momento;
  /** O que o cliente escreveu e está sem resposta. */
  doCliente: string;
  /** O áudio vai junto: a resposta pode vir vazia. */
  comAudio?: boolean;
};

/**
 * Uma rodada: gera, confere e, se algo não puder sair em nome do consultor,
 * pede de novo uma vez. Persistindo, lança `TextoRecusado` (quem chama pausa).
 */
export async function gerarTurno(p: PedidoDeTurno): Promise<Turno> {
  const rodar = async (correcao?: string) =>
    lerTurno(
      await gerarJson({
        quem: "assistente",
        sistema: PROMPT_ASSISTENTE,
        contexto: [p.contexto, ...(correcao ? [`# Correção\n${correcao}`] : [])],
        mensagens: p.mensagens,
        schema: SCHEMA_ASSISTENTE as unknown as Record<string, unknown>,
      }),
    );
  const pode = (t: Turno): Promessa =>
    p.completou ? "seguir" : t.emAberto || t.parar === "condicao_especial" ? "confirmar" : "nenhuma";
  const problema = (t: Turno): string | null => {
    if (t.parar || t.simularCreditoReais) return null;
    if (!t.resposta) {
      return !t.silenciar && !p.comAudio && t.documentos === "nao"
        ? "Sua resposta veio vazia. Escreva a mensagem, ou preencha silenciar ou parar."
        : null;
    }
    if (quaseIgual(t.resposta, p.anterior)) {
      return "Sua resposta repetiu quase igual a mensagem anterior. Reescreva de outro jeito, mais curto.";
    }
    return problemaNoTexto(t.resposta, p.permitidos, pode(t));
  };

  // Documentos sem ele ter pedido e sem saber o que a Credios faz por ele: uma
  // segunda chance de escrever (owner, 28/12/2026). Se ela insistir, vale a leitura dela.
  const cedo = (t: Turno): string | null => {
    if (t.documentos === "nao" || p.pediuDocumentos || t.simularCreditoReais) return null;
    const falta = p.faltaAntesDoLink?.(t.resposta) ?? [];
    return falta.length
      ? `Ainda é cedo para os documentos: ele não pediu e não sabe ${falta.join("; nem ")}. Responda ao que ele acabou de dizer e, se um desses pontos ajudar nisso, conte. documentos = "nao".`
      : null;
  };

  let turno = await rodar();
  const barrado = problema(turno);
  const parouPorPreco =
    (turno.parar === "desistiu" || turno.parar === "reclamacao") && soAchouCaro(p.doCliente) ? CORRECAO_ACHOU_CARO : null;
  const ajuste =
    barrado ??
    parouPorPreco ??
    (turno.parar ? null : cedo(turno)) ??
    (turno.parar || turno.simularCreditoReais ? null : excessoNaResposta(turno.resposta, p.doCliente, p.momento));
  if (ajuste) {
    let outra = await rodar(ajuste);
    let segundo = problema(outra);
    // Parar deixa o cliente sem resposta: antes disso, mais uma tentativa.
    if (barrado && segundo) {
      outra = await rodar(`${barrado} ${segundo}`);
      segundo = problema(outra);
    }
    if (!segundo) turno = outra;
    // Só o que não pode sair em nome do consultor para a conversa. Num ajuste de
    // estilo em que a segunda saiu pior, vale a primeira: ela já tinha passado.
    else if (barrado) throw new TextoRecusado(segundo);
  }
  // Parou: o cliente só ouve algo nas paradas que pedem uma frase, e se ela passar na conferência.
  if (turno.parar && (!DESPEDE.includes(turno.parar) || problemaNoTexto(turno.resposta, p.permitidos, pode(turno)))) {
    turno.resposta = "";
  }
  if (turno.resposta) {
    turno.resposta = aparar(turno.resposta, { primeiroNome: p.primeiroNome, anterior: p.anterior });
    if (p.comAudio) turno.resposta = semAnuncioDoAudio(turno.resposta);
  }
  return turno;
}
