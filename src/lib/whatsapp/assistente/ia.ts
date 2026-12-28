import "server-only";

import { gerarJson, type Mensagem } from "@/lib/ia/conversa";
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
}): Promise<Turno> {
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
    if (t.parar || t.simularCreditoReais || !t.resposta) {
      return !t.parar && !t.simularCreditoReais && !t.silenciar && t.documentos === "nao"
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
    const falta = p.faltaAntesDoLink?.(t.resposta) ?? [];
    if (!falta.length) return null;
    return p.pediuDocumentos
      ? `Ele pediu para seguir, então mantenha documentos = "${t.documentos}". Mas ele ainda não ouviu ${falta.join("; nem ")}. Reescreva a mensagem contando isso em até três frases curtas, sem pergunta.`
      : `Ainda é cedo para os documentos: ele não ouviu ${falta.join("; nem ")}. Escreva outra mensagem, ligada ao que ele acabou de dizer, que conte UM desses pontos. Se couber pergunta, que seja sobre o pedido (parcela, prazo, outro banco), nunca sobre o trabalho dele. documentos = "nao".`;
  };

  let turno = await rodar();
  const barrado = problema(turno);
  const parouPorPreco =
    (turno.parar === "desistiu" || turno.parar === "reclamacao") && soAchouCaro(p.doCliente) ? CORRECAO_ACHOU_CARO : null;
  const ajuste =
    barrado ??
    parouPorPreco ??
    cedo(turno) ??
    (turno.parar || turno.simularCreditoReais ? null : excessoNaResposta(turno.resposta, p.doCliente, p.momento));
  if (ajuste) {
    const outra = await rodar(ajuste);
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
