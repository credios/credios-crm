import { formatBrlInteiro } from "@/lib/formatters/currency";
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
  /** "amanhã às 14h" (`reuniaoFalada`). Resolve {{reuniao_quando}}. */
  reuniaoQuando?: string | null;
  /** Link do Meet da reunião marcada. Resolve {{reuniao_link}}. */
  reuniaoLink?: string | null;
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
 * milhão". O valor precisa soar natural, não exato. Sem valor no lead devolve
 * `null`: nenhum número é inventado (antes saía "R$ 500 mil").
 */
export function valorCreditoRedondo(valorCentavos: number | null): string | null {
  const reais = valorCentavos != null ? valorCentavos / 100 : null;
  if (!reais || reais <= 0) return null;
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

const FMT_REUNIAO = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const FMT_YMD = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/** "hoje às 14h", "amanhã às 10h30", "quinta-feira, 08/01, às 14h". */
export function reuniaoFalada(inicio: Date, agora: Date = new Date()): string {
  const partes = FMT_REUNIAO.formatToParts(inicio);
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? "";
  const minuto = p("minute");
  const hora = `às ${Number(p("hour"))}h${minuto === "00" ? "" : minuto}`;
  const dia = FMT_YMD.format(inicio);
  if (dia === FMT_YMD.format(agora)) return `hoje ${hora}`;
  if (dia === FMT_YMD.format(new Date(agora.getTime() + 86_400_000))) return `amanhã ${hora}`;
  return `${p("weekday")}, ${p("day")}/${p("month")}, ${hora}`;
}

/** No lugar dos links por lead quando a tela só mostra a prévia. */
export const LINKS_PREVIA = {
  agenda: "(link para o cliente escolher o horário)",
  docs: "(link do portal de documentos)",
};

/**
 * Substitui variáveis {{saudacao}}, {{nome}}, {{primeiro_nome}},
 * {{primeiro_nome_consultor}}, {{consultor}}, {{valor_credito}},
 * {{valor_credito_redondo}}, {{valor_imovel}}, {{cidade}}, {{estado}},
 * {{sindico}}, {{resumo_conversa}}, {{proximo_passo}}, {{reuniao_quando}},
 * {{reuniao_link}} no conteúdo do template.
 *
 * Dado em branco vira colchete ("[valor do imóvel]"), igual ao que o próprio
 * texto pede para completar: `pendenciasDoTexto` acha os dois e a tela avisa.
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
  const dado = (valor: string | null | undefined, falta: string) => valor?.trim() || `[${falta}]`;
  const valores: Record<string, () => string> = {
    saudacao: () => getSaudacao(),
    nome: () => dado(nomeFormatado, "nome"),
    primeiro_nome: () => dado(primeiroNome, "nome"),
    // Condomínio: {{nome}} é o condomínio; quem lê a mensagem é o síndico.
    sindico: () => dado(primeiroNomeSindico, "nome do síndico"),
    consultor: () => dado(consultorFormatado, "seu nome"),
    primeiro_nome_consultor: () => dado(primeiroNomeConsultor, "seu nome"),
    valor_credito: () =>
      dado(lead.valorCreditoCentavos ? formatBrlInteiro(lead.valorCreditoCentavos) : null, "valor do crédito"),
    valor_credito_redondo: () => dado(valorCreditoRedondo(lead.valorCreditoCentavos), "valor do crédito"),
    valor_imovel: () =>
      dado(lead.valorImovelCentavos ? formatBrlInteiro(lead.valorImovelCentavos) : null, "valor do imóvel"),
    resumo_conversa: () => dado(lead.resumoConversa, "o que ele contou à Heloísa"),
    proximo_passo: () => lead.proximoPasso ?? "",
    reuniao_quando: () => dado(lead.reuniaoQuando, "dia e hora da reunião"),
    reuniao_link: () => dado(lead.reuniaoLink, "link da reunião"),
    cidade: () => dado(lead.cidade, "cidade"),
    estado: () => dado(lead.estado, "estado"),
  };
  // Numa passada só: o valor de uma variável nunca é lido como outra variável.
  return content.replace(/\{\{(\w+)\}\}/g, (inteira, chave: string) =>
    Object.hasOwn(valores, chave) ? valores[chave]!() : inteira,
  );
}

/** Condomínio fictício pro preview de templates de CONDOMINIO. */
/** As variáveis que o editor oferece, com o nome que o admin entende. */
export const VARIAVEIS: { chave: string; rotulo: string; so?: "CGI" | "CONDOMINIO" }[] = [
  { chave: "saudacao", rotulo: "Bom dia / Boa tarde" },
  { chave: "primeiro_nome", rotulo: "Primeiro nome", so: "CGI" },
  { chave: "sindico", rotulo: "Nome do síndico", so: "CONDOMINIO" },
  { chave: "nome", rotulo: "Nome do condomínio", so: "CONDOMINIO" },
  { chave: "primeiro_nome_consultor", rotulo: "Seu primeiro nome" },
  { chave: "valor_credito", rotulo: "Valor do crédito" },
  { chave: "valor_imovel", rotulo: "Valor do imóvel", so: "CGI" },
  { chave: "resumo_conversa", rotulo: "O que ele contou à Heloísa", so: "CGI" },
  { chave: "proximo_passo", rotulo: "Reunião marcada ou oferta de ligação", so: "CGI" },
  { chave: "reuniao_quando", rotulo: "Dia e hora da reunião", so: "CGI" },
  { chave: "reuniao_link", rotulo: "Link da reunião", so: "CGI" },
  { chave: "link_agenda", rotulo: "Link para marcar reunião", so: "CGI" },
  { chave: "link_docs", rotulo: "Link dos documentos", so: "CGI" },
];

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
  reuniaoQuando: "amanhã às 14h",
  reuniaoLink: "https://meet.google.com/exemplo",
  resumoConversa:
    "crédito de R$ 350.000 para capital de giro, com um apartamento quitado em Blumenau como garantia",
  proximoPasso:
    "Ficou alguma dúvida que eu já possa responder? Se preferir falar por telefone, me diga o melhor horário e eu te ligo.",
};
