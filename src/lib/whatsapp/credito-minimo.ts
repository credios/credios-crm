// O cliente falou em menos do que o crédito mínimo (owner, 29/12/2026). Um
// cliente simulou R$ 240 mil no site, baixou para R$ 50 mil na conversa, e a
// Heloísa aceitou, mandou outro PDF e passou o caso ao consultor.
//
// Agora ela conta o mínimo e pergunta se esse valor interessa. Até ele
// responder, o cadastro fica com o valor anterior, nenhuma simulação sai e o
// caso não anda. Não quis: agradece e o lead é desqualificado, sem consultor.
// Puro: quem lê a conversa é a IA, quem decide é este arquivo.

import { LTV_MAX, REUNIAO_MIN_CREDITO_CENTAVOS } from "@/lib/politica-credito";

export const CREDITO_MINIMO_REAIS = REUNIAO_MIN_CREDITO_CENTAVOS / 100;

/** Motivo gravado no lead (o mesmo da lista de Encerrar). */
export const MOTIVO_ABAIXO_DO_MINIMO = "Crédito abaixo do mínimo";

/** O que a IA leu: ele topa o mínimo, ou já sabe dele e não quer. */
export type RespostaAoMinimo = "aceita" | "recusa";

export type PassoDoMinimo =
  /** Nada a ver com o mínimo, ou resolvido: a conversa segue. */
  | "segue"
  /** Falou em menos: contar o mínimo e perguntar. */
  | "explicar"
  /** Já ouviu e ainda não respondeu. */
  | "aguardar"
  /** Já ouviu e não quer. */
  | "encerrar";

export function abaixoDoMinimo(creditoCentavos: number | null | undefined): boolean {
  return creditoCentavos != null && creditoCentavos > 0 && creditoCentavos < REUNIAO_MIN_CREDITO_CENTAVOS;
}

/** O mínimo cabe em 60% deste imóvel? Sem o valor dele, vale perguntar. */
function minimoCabeNoImovel(imovelCentavos: number | null | undefined): boolean {
  return !imovelCentavos || imovelCentavos * LTV_MAX >= REUNIAO_MIN_CREDITO_CENTAVOS;
}

/**
 * O que fazer com o que ele disse nesta troca. `valor` é o crédito que vai para
 * o cadastro (em reais): nunca abaixo do mínimo, e o próprio mínimo quando ele
 * aceita sem dizer número.
 */
export function decidirMinimo(p: {
  /** Crédito que ele falou nesta troca, em reais. */
  dito: number | undefined;
  resposta: RespostaAoMinimo | null;
  /** Já contamos o mínimo e a pergunta ainda está sem resposta. */
  emAberto: boolean;
  /** O mínimo já apareceu numa mensagem nossa (ele pode ter perguntado antes). */
  jaOuviu?: boolean;
  imovelCentavos: number | null | undefined;
}): { passo: PassoDoMinimo; valor: number | undefined } {
  const menos = p.dito != null && abaixoDoMinimo(Math.round(p.dito * 100));
  // Imóvel que não comporta nem o mínimo: não adianta perguntar, o consultor vê.
  if (!minimoCabeNoImovel(p.imovelCentavos)) return { passo: "segue", valor: p.dito };
  if (p.emAberto && p.resposta === "aceita") {
    return { passo: "segue", valor: menos || p.dito == null ? CREDITO_MINIMO_REAIS : p.dito };
  }
  // Recusa só vale de quem já ouviu o mínimo de nós e quer menos: ninguém é
  // encerrado sem ter tido a chance de dizer que 100 mil serve.
  if (p.resposta === "recusa" && (menos ? p.emAberto || p.jaOuviu : p.emAberto && p.dito == null)) {
    return { passo: "encerrar", valor: undefined };
  }
  if (menos) return { passo: "explicar", valor: undefined };
  if (p.emAberto && p.dito == null) return { passo: "aguardar", valor: undefined };
  return { passo: "segue", valor: p.dito };
}

const RE_MINIMO = /(m[íi]nim|a partir d)[^.?!]{0,80}(100 ?mil|100[.,]?000)|(100 ?mil|100[.,]?000)[^.?!]{0,40}m[íi]nim/i;

/** O texto conta o mínimo (e não só cita R$ 100 mil)? */
export function contaOMinimo(texto: string): boolean {
  // Os pontos de "R$ 100.000" não fecham a frase.
  return RE_MINIMO.test(texto.replace(/(\d)\.(?=\d{3})/g, "$1"));
}

const PERGUNTA_DO_MINIMO = "Esse valor te interessa?";

/** A resposta dela, se conta o mínimo e pergunta; senão, o texto pronto. */
export function textoDoMinimo(resposta: string): string {
  if (!contaOMinimo(resposta)) return `Hoje a gente trabalha com crédito a partir de R$ 100 mil. ${PERGUNTA_DO_MINIMO}`;
  return resposta.includes("?") ? resposta : `${resposta.trim()} ${PERGUNTA_DO_MINIMO}`;
}

/** Não quis o mínimo: despedida, com a porta aberta. */
export function msgAbaixoDoMinimo(primeiroNome: string): string {
  return [
    `Entendo${primeiroNome ? `, ${primeiroNome}` : ""}. Como hoje a gente trabalha a partir de R$ 100 mil, neste momento não vamos conseguir seguir com a sua solicitação.`,
    "Se mais para a frente você precisar desse valor ou de mais, é só me escrever por aqui. Obrigada pela confiança!",
  ].join("\n\n");
}
