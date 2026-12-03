import type { TemplateLeadVars } from "@/lib/templates";

/**
 * Impedimento que nenhum ajuste no cadastro resolve: a mensagem leva um link que
 * a ficha não gera. Devolve o motivo ou `null`.
 */
export function motivoMensagemBloqueada(
  conteudo: string,
  opcoes: { podeGerarLinkDocs: boolean },
): string | null {
  const tem = (variavel: string) => conteudo.includes(`{{${variavel}}}`);

  if (tem("link_agenda")) {
    return "leva o link da agenda; use o passo da cadência";
  }
  if (tem("link_docs") && !opcoes.podeGerarLinkDocs) {
    return "leva o link do portal de documentos; você não pode gerá-lo";
  }
  return null;
}

/**
 * Dados do lead que a mensagem usa e que estão em branco ("o valor do imóvel").
 * No texto, cada um vira um "—". Completar o cadastro resolve.
 */
export function dadosQueFaltam(conteudo: string, lead: TemplateLeadVars): string[] {
  const tem = (variavel: string) => conteudo.includes(`{{${variavel}}}`);
  const faltam: string[] = [];

  if (tem("valor_credito") && lead.valorCreditoCentavos == null) faltam.push("o valor buscado");
  if (tem("valor_imovel") && lead.valorImovelCentavos == null) faltam.push("o valor do imóvel");
  if (tem("cidade") && !lead.cidade) faltam.push("a cidade");
  if (tem("estado") && !lead.estado) faltam.push("o estado");
  if (tem("sindico") && !lead.sindico?.trim()) faltam.push("o nome do síndico");
  return faltam;
}

/** "o valor buscado e a cidade" / "o valor buscado, a cidade e o estado". */
export function listarDados(itens: string[]): string {
  if (itens.length <= 1) return itens[0] ?? "";
  return `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/**
 * Uma mensagem pronta só pode sair pelo WhatsApp (aberto pela ficha, com o
 * contato registrado) se não tem bloqueio e todas as variáveis têm valor.
 * Devolve o motivo ("falta o valor do imóvel") ou `null` quando está tudo certo.
 * Copiar, por outro lado, só é impedido pelo bloqueio: com dado em branco a
 * mensagem copia avisando o que falta (`dadosQueFaltam`).
 */
export function motivoMensagemIndisponivel(
  conteudo: string,
  lead: TemplateLeadVars,
  opcoes: { podeGerarLinkDocs: boolean },
): string | null {
  const bloqueio = motivoMensagemBloqueada(conteudo, opcoes);
  if (bloqueio) return bloqueio;
  const faltam = dadosQueFaltam(conteudo, lead);
  return faltam[0] ? `falta ${faltam[0]}` : null;
}

/** Variável que sobrou sem substituir (digitada errado no template, por exemplo). */
export function variaveisSemValor(texto: string): string[] {
  return texto.match(/\{\{[\w]+\}\}/g) ?? [];
}
