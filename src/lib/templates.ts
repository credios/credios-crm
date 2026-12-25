import { formatBrlFromCents } from "@/lib/formatters/currency";
import { formatProperName } from "@/lib/formatters/proper-name";

export type TemplateLeadVars = {
  nome: string;
  cidade: string | null;
  estado: string | null;
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
  /** Nome do consultor logado (assina mensagens). Resolve {{consultor}}. */
  consultor?: string | null;
  /** Condomínio: nome do síndico. Resolve {{sindico}} (primeiro nome). */
  sindico?: string | null;
  /** O que o cliente já contou à Heloísa. Resolve {{resumo_conversa}}. */
  resumoConversa?: string | null;
  /** Convite conforme haja reunião marcada ou não. Resolve {{proximo_passo}}. */
  proximoPasso?: string | null;
};

/**
 * Retorna saudação adequada ao horário do dia (regra confirmada pelo owner):
 *   00:00 – 11:59 → "Bom dia"
 *   12:00 – 17:59 → "Boa tarde"
 *   18:00 – 23:59 → "Boa noite"
 *
 * SEMPRE em horário de Brasília — renderTemplate também roda no SERVER
 * (cadência da Mesa, links do wa.me), e a Vercel opera em UTC: usar a hora
 * local do processo dava "Boa noite" às 17h de Brasília (20h UTC).
 */
export function getSaudacao(now: Date = new Date()): "Bom dia" | "Boa tarde" | "Boa noite" {
  const h = Number(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

/**
 * Arredonda o valor buscado pro número "redondo" mais próximo, em linguagem
 * de conversa: 480k → "R$ 500 mil", 620k → "R$ 600 mil", 1.35M → "R$ 1,4
 * milhão". Usado em mensagens de prova social ("atendi um caso parecido, na
 * faixa dos X") — o valor precisa soar natural, não exato. Sem valor no lead,
 * cai num meio-de-mercado genérico.
 */
export function valorCreditoRedondo(valorCentavos: number | null): string {
  const reais = valorCentavos != null ? valorCentavos / 100 : null;
  if (!reais || reais <= 0) return "R$ 500 mil";
  if (reais < 1_000_000) {
    // passo de 50 mil (mínimo 100 mil pra frase fazer sentido)
    const redondo = Math.max(100_000, Math.round(reais / 50_000) * 50_000);
    if (redondo >= 1_000_000) return "R$ 1 milhão";
    return `R$ ${Math.round(redondo / 1000)} mil`;
  }
  // acima de 1M: passo de 100 mil → "R$ 1,4 milhão" / "R$ 2 milhões"
  const milhoes = Math.round(reais / 100_000) / 10;
  const inteiro = Number.isInteger(milhoes);
  const num = inteiro ? String(milhoes) : milhoes.toFixed(1).replace(".", ",");
  return `R$ ${num} ${milhoes >= 2 ? "milhões" : "milhão"}`;
}

/**
 * Substitui variáveis {{saudacao}}, {{nome}}, {{primeiro_nome}},
 * {{primeiro_nome_consultor}}, {{consultor}}, {{valor_credito}},
 * {{valor_credito_redondo}}, {{valor_imovel}}, {{cidade}}, {{estado}},
 * {{sindico}}, {{resumo_conversa}}, {{proximo_passo}} no conteúdo do template.
 *
 * Nomes (lead e consultor) passam por `formatProperName` antes da substituição
 * — o cliente preenche o form em qualquer caixa ("FABIANA", "fabiana") mas a
 * mensagem que o consultor envia sai sempre com a forma canônica ("Fabiana").
 */
export function renderTemplate(
  content: string,
  lead: TemplateLeadVars,
  /** Links por lead ({{link_agenda}}, {{link_docs}}) — gerados server-side pela
   *  cadência; quando ausentes, os placeholders ficam como estão. */
  links?: { agenda?: string; docs?: string },
): string {
  const nomeFormatado = formatProperName(lead.nome);
  const primeiroNome = nomeFormatado.split(/\s+/)[0] ?? "";
  const consultorFormatado = formatProperName(lead.consultor);
  const primeiroNomeConsultor = consultorFormatado.split(/\s+/)[0] ?? "";
  const primeiroNomeSindico = formatProperName(lead.sindico).split(/\s+/)[0] ?? "";
  if (links?.agenda) content = content.replace(/\{\{link_agenda\}\}/g, links.agenda);
  if (links?.docs) content = content.replace(/\{\{link_docs\}\}/g, links.docs);
  return content
    .replace(/\{\{saudacao\}\}/g, getSaudacao())
    .replace(/\{\{nome\}\}/g, nomeFormatado)
    .replace(/\{\{primeiro_nome\}\}/g, primeiroNome)
    // Condomínio: {{nome}} é o condomínio; quem lê a mensagem é o síndico.
    .replace(/\{\{sindico\}\}/g, primeiroNomeSindico)
    .replace(/\{\{consultor\}\}/g, consultorFormatado || "—")
    .replace(/\{\{primeiro_nome_consultor\}\}/g, primeiroNomeConsultor || "—")
    .replace(
      /\{\{valor_credito\}\}/g,
      lead.valorCreditoCentavos != null
        ? formatBrlFromCents(lead.valorCreditoCentavos)
        : "—",
    )
    .replace(
      /\{\{valor_credito_redondo\}\}/g,
      valorCreditoRedondo(lead.valorCreditoCentavos),
    )
    .replace(
      /\{\{valor_imovel\}\}/g,
      lead.valorImovelCentavos != null
        ? formatBrlFromCents(lead.valorImovelCentavos)
        : "—",
    )
    .replace(/\{\{resumo_conversa\}\}/g, lead.resumoConversa ?? "—")
    .replace(/\{\{proximo_passo\}\}/g, lead.proximoPasso ?? "")
    .replace(/\{\{cidade\}\}/g, lead.cidade ?? "—")
    .replace(/\{\{estado\}\}/g, lead.estado ?? "—");
}

/** Condomínio fictício pro preview de templates de CONDOMINIO. */
export const SAMPLE_CONDOMINIO: TemplateLeadVars = {
  nome: "Condomínio Edifício Solar das Palmeiras",
  cidade: "Blumenau",
  estado: "SC",
  valorCreditoCentavos: 30_000_000,
  valorImovelCentavos: null,
  consultor: "Gabriel Marinho",
  sindico: "ANA PAULA SOUZA",
};

/** Lead fictício pra preview no editor de templates. Inclui caixa irregular
 *  pra deixar visível no preview que `formatProperName` está em ação. */
export const SAMPLE_LEAD: TemplateLeadVars = {
  nome: "MARIA DA SILVA SOBRENOME",
  cidade: "Blumenau",
  estado: "SC",
  valorCreditoCentavos: 35_000_000,
  valorImovelCentavos: 80_000_000,
  consultor: "Gabriel Marinho",
  resumoConversa:
    "crédito de R$ 350.000 para capital de giro, com um apartamento quitado em Blumenau como garantia",
  proximoPasso:
    "Ficou alguma dúvida que eu já possa responder? Se preferir falar por telefone, me diga o melhor horário e eu te ligo.",
};
