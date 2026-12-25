import { ehMensagemDeQuemConversou } from "@/lib/leads/conversou";

// O que ainda precisa ser completado numa mensagem antes de ela sair. Avisa,
// mas não trava: com pendência, copiar e abrir pedem um segundo toque. A única
// coisa que nunca sai é variável crua ("{{nome}}"). Puro: vale na tela e no
// servidor (que responde 409 com a lista, para nada escapar pela Minha mesa).

export type Pendencia = {
  /** O trecho como aparece ("[valor do imóvel]"). */
  trecho: string;
  inicio: number;
  fim: number;
};

/** Trechos entre colchetes, na ordem em que aparecem. */
export function pendenciasDoTexto(texto: string): Pendencia[] {
  return Array.from(texto.matchAll(/\[[^[\]\n]{1,80}\]/g), (m) => ({
    trecho: m[0],
    inicio: m.index,
    fim: m.index + m[0].length,
  }));
}

/** "[valor do imóvel]" → "valor do imóvel"; repetido aparece uma vez. */
export function rotulosDasPendencias(pendencias: Pick<Pendencia, "trecho">[]): string[] {
  return Array.from(new Set(pendencias.map((p) => p.trecho.slice(1, -1))));
}

/** "valor buscado e cidade" / "valor buscado, cidade e estado". */
export function listarDados(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/** Variável que sobrou sem substituir (digitada errado no template, por exemplo). */
export function variaveisSemValor(texto: string): string[] {
  return texto.match(/\{\{[^{}]*\}\}/g) ?? [];
}

/**
 * Por que o texto não pode sair agora, ou `null`. `variaveis` nunca sai;
 * `pendencias` sai quando a pessoa confirma.
 */
export function motivoParaSegurar(
  texto: string,
  confirmou: boolean,
): { tipo: "variaveis" | "pendencias"; itens: string[]; mensagem: string } | null {
  const variaveis = variaveisSemValor(texto);
  if (variaveis.length > 0) {
    return {
      tipo: "variaveis",
      itens: variaveis,
      mensagem: `O texto tem ${listarDados(variaveis)} sem preencher. Avise o admin para corrigir a mensagem.`,
    };
  }
  if (confirmou) return null;
  const itens = rotulosDasPendencias(pendenciasDoTexto(texto));
  return itens.length > 0
    ? { tipo: "pendencias", itens, mensagem: `Troque antes de enviar: ${listarDados(itens)}.` }
    : null;
}

/**
 * Impedimento que nenhum ajuste no texto resolve: a mensagem não serve para este
 * lead, ou leva um link que a pessoa não pode gerar. Devolve o motivo ou `null`.
 */
export function motivoMensagemBloqueada(
  conteudo: string,
  opcoes: { podeGerarLinks: boolean; conversouComHeloisa: boolean },
): string | null {
  if (ehMensagemDeQuemConversou(conteudo) && !opcoes.conversouComHeloisa) {
    return "só para o primeiro contato com quem já conversou com a Heloísa";
  }
  if (/\{\{link_(agenda|docs)\}\}/.test(conteudo) && !opcoes.podeGerarLinks) {
    return "leva um link que só existe no crédito com garantia de imóvel";
  }
  return null;
}

/** A mensagem leva um link feito na hora, para este cliente. */
export const levaLink = (conteudo: string) => /\{\{link_(agenda|docs)\}\}/.test(conteudo);
