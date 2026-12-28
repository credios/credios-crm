import "server-only";

import { gerarJson, type Mensagem } from "@/lib/ia/conversa";
import { problemaComAudio } from "@/lib/whatsapp/audios/regras";
import { AUDIOS, ehAudioId, type AudioId } from "@/lib/whatsapp/audios/roteiros";
import { aparar, quaseIgual } from "@/lib/whatsapp/guardas";
import { CORRECAO_ACHOU_CARO, excessoNaResposta, soAchouCaro, type Momento } from "@/lib/whatsapp/momento";

import { PROMPT_ASSISTENTE, SCHEMA_ASSISTENTE } from "./prompt";
import { limparEscrita, MOTIVOS_DA_IA, problemaNoTexto, type MotivoDaIA, type NumerosPermitidos } from "./regras";

export type Turno = {
  resposta: string;
  documentos: "nao" | "link" | "lista";
  simularCreditoReais: number | null;
  naoDeclaraIr: boolean;
  /** Documentos em falta que não entram na lista desta vez (nomes do contexto). */
  foraDaLista: string[];
  /** Áudio com a voz do consultor, mandado depois da resposta. */
  audio: AudioId | null;
  silenciar: boolean;
  parar: MotivoDaIA | null;
  nota: string;
};

function lerTurno(json: string): Turno {
  const inicio = json.indexOf("{");
  const fim = json.lastIndexOf("}");
  const o = JSON.parse(json.slice(inicio, fim + 1)) as Record<string, unknown>;
  const parar = MOTIVOS_DA_IA.find((m) => m === o.parar) ?? null;
  const credito = Number(o.simular_credito_reais);
  return {
    resposta: typeof o.resposta === "string" ? limparEscrita(o.resposta) : "",
    documentos: o.documentos === "link" || o.documentos === "lista" ? o.documentos : "nao",
    simularCreditoReais: Number.isFinite(credito) && credito > 0 ? credito : null,
    naoDeclaraIr: o.nao_declara_ir === true,
    foraDaLista: Array.isArray(o.fora_da_lista) ? o.fora_da_lista.filter((x) => typeof x === "string") : [],
    audio: !parar && ehAudioId(o.audio) ? o.audio : null,
    silenciar: o.silenciar === true,
    parar,
    nota: typeof o.nota === "string" ? o.nota.replace(/\s+/g, " ").trim().slice(0, 300) : "",
  };
}

/** A resposta não passou na conferência nem na segunda tentativa. */
export class TextoRecusado extends Error {}

/**
 * Uma rodada: gera, confere e, se algo não puder sair em nome do consultor,
 * pede de novo uma vez. Persistindo, lança `TextoRecusado` (quem chama pausa).
 */
export async function gerarTurno(p: {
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
  momento: Momento;
  /** O que o cliente escreveu e está sem resposta. */
  doCliente: string;
  /** Os áudios que cabem agora e o que já passou da hora de mandar. */
  audios?: { disponiveis: AudioId[]; cobrar: AudioId | null };
  /** A documentação acaba de ficar completa e o áudio do sistema diz tudo: a resposta pode vir vazia. */
  podeCalar?: boolean;
}): Promise<Turno> {
  const cabem = p.audios?.disponiveis ?? [];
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
  const problema = (t: Turno): string | null => {
    if (t.audio && !cabem.includes(t.audio)) {
      return `O áudio ${t.audio} não está entre os disponíveis agora. Deixe audio = "nao" e responda em texto.`;
    }
    if (/\[\s*áudio/i.test(t.resposta)) return "Não escreva o áudio na resposta: para mandar, use o campo audio.";
    if (t.parar || t.simularCreditoReais || !t.resposta) {
      return !t.parar && !t.simularCreditoReais && !t.silenciar && !t.audio && !p.podeCalar && t.documentos === "nao"
        ? "Sua resposta veio vazia. Escreva a mensagem, ou preencha silenciar ou parar."
        : null;
    }
    if (quaseIgual(t.resposta, p.anterior)) {
      return "Sua resposta repetiu quase igual a mensagem anterior. Reescreva de outro jeito, mais curto.";
    }
    return problemaNoTexto(t.resposta, p.permitidos);
  };

  // Documentos sem ele saber o que a Credios faz por ele: uma segunda chance de
  // escrever (owner, 28/12/2026). Se ela insistir, vale a leitura dela da conversa.
  const cedo = (t: Turno): string | null => {
    if (t.documentos === "nao" || t.parar || t.simularCreditoReais) return null;
    const falta = p.faltaAntesDoLink?.([t.resposta, t.audio ? AUDIOS[t.audio].texto.consultor : ""].join("\n")) ?? [];
    if (!falta.length) return null;
    return p.pediuDocumentos
      ? `Ele pediu para seguir, então mantenha documentos = "${t.documentos}". Mas ele ainda não ouviu ${falta.join("; nem ")}. Reescreva a mensagem contando isso em até três frases curtas, sem pergunta.`
      : `Ainda é cedo para os documentos: ele não ouviu ${falta.join("; nem ")}. Escreva outra mensagem, ligada ao que ele acabou de dizer, que conte UM desses pontos. Se couber pergunta, que seja sobre o pedido (parcela, prazo, outro banco), nunca sobre o trabalho dele. documentos = "nao".`;
  };

  // O "como funciona" vai em toda conversa que se desenvolve (owner, 28/12/2026).
  const cobrar = (t: Turno): string | null => {
    const a = p.audios?.cobrar;
    if (!a || t.audio || t.parar || t.silenciar || t.simularCreditoReais) return null;
    const segue = p.pediuDocumentos ? t.documentos : "nao";
    const falta = segue === "nao" ? [] : (p.faltaAntesDoLink?.([t.resposta, AUDIOS[a].texto.consultor].join("\n")) ?? []);
    return `Está na hora do áudio que conta como a Credios trabalha: preencha audio = "${a}" e documentos = "${segue}". Reescreva a resposta em até duas frases, só com o que ele perguntou ou disse agora${
      falta.length ? ` e com isto, que o áudio não conta: ${falta.join("; ")}` : ""
    }. Não explique a Credios nem fale do áudio. Se couber, termine com uma pergunta: ela sai depois do áudio.`;
  };

  let turno = await rodar();
  const barrado = problema(turno);
  const parouPorPreco =
    (turno.parar === "desistiu" || turno.parar === "reclamacao") && soAchouCaro(p.doCliente) ? CORRECAO_ACHOU_CARO : null;
  const ajuste =
    barrado ??
    parouPorPreco ??
    cobrar(turno) ??
    cedo(turno) ??
    (turno.parar || turno.simularCreditoReais
      ? null
      : ((turno.audio && turno.resposta ? problemaComAudio(turno.resposta, turno.audio, "consultor") : null) ??
        excessoNaResposta(turno.resposta, p.doCliente, p.momento)));
  if (ajuste) {
    const outra = await rodar(ajuste);
    // Insistiu num áudio que não cabe, mas escreveu: vai só o texto.
    if (outra.audio && outra.resposta && !cabem.includes(outra.audio)) outra.audio = null;
    const segundo = problema(outra);
    if (!segundo) turno = outra;
    // Só o que não pode sair em nome do consultor para a conversa. Num ajuste de
    // estilo em que a segunda saiu pior, vale a primeira: ela já tinha passado.
    else if (barrado) throw new TextoRecusado(segundo);
  }
  // Parou, mas sabia responder parte: essa parte sai só se passar na mesma conferência.
  if (turno.parar && (turno.parar !== "fora_da_base" || problemaNoTexto(turno.resposta, p.permitidos))) {
    turno.resposta = "";
  }
  if (turno.resposta) {
    turno.resposta = aparar(turno.resposta, { primeiroNome: p.primeiroNome, anterior: p.anterior });
  }
  return turno;
}
