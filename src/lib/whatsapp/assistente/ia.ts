import "server-only";

import { gerarJson, type Mensagem } from "@/lib/ia/conversa";
import { aparar, quaseIgual } from "@/lib/whatsapp/guardas";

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

  let turno = await rodar();
  const primeiro = problema(turno);
  if (primeiro) {
    turno = await rodar(primeiro);
    const segundo = problema(turno);
    if (segundo) throw new TextoRecusado(segundo);
  }
  if (turno.resposta) {
    turno.resposta = aparar(turno.resposta, { primeiroNome: p.primeiroNome, anterior: p.anterior });
  }
  return turno;
}
