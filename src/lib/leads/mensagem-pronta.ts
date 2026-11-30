import type { TemplateLeadVars } from "@/lib/templates";

/**
 * Uma mensagem pronta só pode ir ao cliente se todas as variáveis dela têm
 * valor. Devolve o motivo ("falta o valor do imóvel") ou `null` quando está
 * tudo certo. O menu do WhatsApp desativa a mensagem e mostra o motivo, em vez
 * de deixar sair um "—" no meio do texto.
 */
export function motivoMensagemIndisponivel(
  conteudo: string,
  lead: TemplateLeadVars,
  opcoes: { podeGerarLinkDocs: boolean },
): string | null {
  const tem = (variavel: string) => conteudo.includes(`{{${variavel}}}`);

  if (tem("link_agenda")) {
    return "leva o link da agenda; use o passo da cadência";
  }
  if (tem("link_docs") && !opcoes.podeGerarLinkDocs) {
    return "leva o link do portal de documentos; você não pode gerá-lo";
  }
  if (tem("valor_credito") && lead.valorCreditoCentavos == null) return "falta o valor buscado";
  if (tem("valor_imovel") && lead.valorImovelCentavos == null) return "falta o valor do imóvel";
  if (tem("cidade") && !lead.cidade) return "falta a cidade";
  if (tem("estado") && !lead.estado) return "falta o estado";
  if (tem("sindico") && !lead.sindico?.trim()) return "falta o nome do síndico";
  return null;
}

/** Variável que sobrou sem substituir (digitada errado no template, por exemplo). */
export function variaveisSemValor(texto: string): string[] {
  return texto.match(/\{\{[\w]+\}\}/g) ?? [];
}
