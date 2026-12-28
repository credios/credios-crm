// Documentação ESSENCIAL = a lista INICIAL do cliente (src/lib/documentos/lista.ts,
// fonte única). Aqui fica o que a Heloísa faz com ela: o que já chegou, o que
// falta, o texto do pedido e o destino de cada arquivo lido.
// Puro (sem banco): testado em tests/documentos-essenciais.test.ts.

import {
  listaInicial,
  normEstadoCivil,
  valePara,
  type CategoriaDoc,
  type ItemLista,
  type PerfilDocs,
} from "@/lib/documentos/lista";
import { doMaisFacil } from "@/lib/portal/ajuda";
import { mesmoNome } from "@/lib/pre-analise/politica";

export type { PerfilDocs } from "@/lib/documentos/lista";
export type ItemEssencial = ItemLista;

/** Documento já no lead (lead_documentos), com o que a leitura da IA achou. */
export type DocRecebido = {
  tipo: string;
  rotulo: string;
  /** Daqui para baixo, só para arquivo lido pela IA (null/ausente = não lido). */
  legivel?: boolean | null;
  /** O que a IA reconheceu no arquivo (TIPOS_LIDOS). */
  tipoLido?: string | null;
  /** Está protegido por senha (por isso não abriu). */
  comSenha?: boolean;
  /** O cliente pôs outro documento neste item: o nome do que chegou. */
  outroDocumento?: string | null;
  /** Documento pessoal em nome de quem não é o cliente nem o cônjuge (piloto). */
  outraPessoa?: string | null;
  /** Idem, já perguntado ao cliente: aceito, e o consultor fica sabendo. */
  outraPessoaAceita?: string | null;
  /** Matrícula: páginas da matrícula neste arquivo (0/null = não sei). */
  paginas?: number | null;
  /** Matrícula: total impresso no documento, ex. 4 em "página 1 de 4". */
  paginasTotal?: number | null;
  /** Matrícula: a última página do arquivo avisa que continua em outra. */
  continua?: boolean | null;
};

/** Itens da lista inicial deste cliente, na ordem do pedido. */
export function itensEssenciais(p: PerfilDocs): ItemEssencial[] {
  return listaInicial(p);
}

export type StatusItem = ItemEssencial & {
  ok: boolean;
  /** Por que ainda não está ok (quando chegou algo, mas não serve). */
  pendencia: string | null;
  /** Aceito, com algo para o consultor saber (não vai para o cliente). */
  observacao?: string | null;
  /** Não precisa vir ("não declaro IR"): está ok, mas não chegou nada. */
  dispensado?: boolean;
};

const RE_IR_DECLARACAO = /declara/i;
const RE_IR_RECIBO = /recibo/i;

/** O arquivo traz a declaração, o recibo ou os dois? Não lido = os dois. */
function partesDoIr(d: DocRecebido): { declaracao: boolean; recibo: boolean } {
  if (d.tipoLido === "irpf_completo") return { declaracao: true, recibo: true };
  if (d.tipoLido === "irpf_declaracao") return { declaracao: true, recibo: false };
  if (d.tipoLido === "irpf_recibo") return { declaracao: false, recibo: true };
  const declaracao = RE_IR_DECLARACAO.test(d.rotulo);
  const recibo = RE_IR_RECIBO.test(d.rotulo);
  return declaracao === recibo ? { declaracao: true, recibo: true } : { declaracao, recibo };
}

/**
 * Faltam páginas na matrícula? Só com prova: o próprio documento diz que tem
 * mais páginas do que chegaram, ou tudo que chegou termina avisando que
 * continua. Data da certidão e falta do fecho NÃO contam: matrícula antiga ou
 * de simples conferência serve para começar (owner, 24/12/2026).
 */
export function paginasFaltandoNaMatricula(legiveis: DocRecebido[]): string | null {
  if (!legiveis.length || legiveis.some((d) => d.continua == null)) return null;
  const total = Math.max(0, ...legiveis.map((d) => d.paginasTotal ?? 0));
  const recebidas = legiveis.reduce((n, d) => n + Math.max(1, d.paginas ?? 0), 0);
  if (total > recebidas) {
    return `parece que faltam páginas: ${recebidas === 1 ? "chegou 1" : `chegaram ${recebidas}`} de ${total}`;
  }
  if (!total && legiveis.every((d) => d.continua === true)) {
    return "parece que falta a continuação: a página que chegou avisa que segue em outra";
  }
  return null;
}

/**
 * Situação de cada item da lista inicial. Regras:
 *  - arquivo ilegível (lido pela IA) não conta, nem outro documento posto no
 *    item por engano;
 *  - matrícula: só falta página com prova, e só pedimos uma vez — depois disso
 *    ela é aceita e o consultor fica sabendo;
 *  - IR lido pela IA precisa da declaração E do recibo;
 *  - IR dispensado quando o cliente diz que não declara;
 *  - documento em nome de outra pessoa não conta até o cliente ser avisado (só
 *    no piloto de atendimento por IA).
 */
export function statusEssenciais(
  perfil: PerfilDocs,
  docs: DocRecebido[],
  opts: {
    irDispensado?: { titular?: boolean; conjuge?: boolean };
    /** Já pedimos as páginas que faltavam (evento `matricula_paginas_pedidas`). */
    matriculaPaginasPedidas?: boolean;
  } = {},
): StatusItem[] {
  return itensEssenciais(perfil).map((item) => {
    const doTipo = docs.filter((d) => valePara(item, d.tipo));
    const legiveis = doTipo.filter((d) => d.legivel !== false && !d.outroDocumento && !d.outraPessoa);
    const deOutro = legiveis.find((d) => d.outraPessoaAceita)?.outraPessoaAceita;
    const observacao = deOutro ? `em nome de ${deOutro}` : null;

    if (item.key === "irpf" || item.key === "conjuge_irpf") {
      const dispensado =
        item.key === "irpf" ? opts.irDispensado?.titular : opts.irDispensado?.conjuge;
      if (dispensado) return { ...item, ok: true, pendencia: null, dispensado: true };
      const partes = legiveis.map(partesDoIr);
      const declaracao = partes.some((p) => p.declaracao);
      const recibo = partes.some((p) => p.recibo);
      if (declaracao && recibo) return { ...item, ok: true, pendencia: null, observacao };
      if (declaracao) return { ...item, ok: false, pendencia: "falta o recibo de entrega" };
      if (recibo) return { ...item, ok: false, pendencia: "falta a declaração completa" };
    } else if (item.key === "matricula" && legiveis.length) {
      const falta = paginasFaltandoNaMatricula(legiveis);
      if (!falta) return { ...item, ok: true, pendencia: null };
      return opts.matriculaPaginasPedidas
        ? { ...item, ok: true, pendencia: null, observacao: falta }
        : { ...item, ok: false, pendencia: falta };
    } else if (legiveis.length) {
      return { ...item, ok: true, pendencia: null, observacao };
    }

    const trocado = doTipo.find((d) => d.outroDocumento);
    const deOutraPessoa = doTipo.find((d) => d.outraPessoa)?.outraPessoa;
    const pendencia = !doTipo.length
      ? null
      : trocado
        ? `parece ser outro documento: ${trocado.outroDocumento}`
        : deOutraPessoa
          ? `parece estar em nome de ${deOutraPessoa}`
        : doTipo.some((d) => d.comSenha)
          ? "o arquivo enviado tem senha"
          : "não consegui ler o arquivo enviado";
    return { ...item, ok: false, pendencia };
  });
}

// Frases da IA que só anunciam a lista ou explicam como mandar — a mensagem
// anexada pelo sistema já diz isso (saía repetido; caso de 26/11/2026).
const RE_ANUNCIO_LISTA =
  /(j[áa] (te )?(mostro|passo|mando|envio|digo)|vou (te )?(mostrar|passar|mandar|enviar|dizer)|pode (me )?(mandar|enviar)[^?]*(por aqui|foto|pdf)|(segue|veja) (a lista|abaixo)|foto[^.!?]* ou [^.!?]*pdf|(mandar|enviar|mandando|enviando)[^.!?]* (aos poucos|de uma vez)|começar (s[óo] )?(pel[oa]|com|por)[^.!?]*\b(RG|CNH)\b)/i;

/** Tira da resposta da IA o que repetiria a mensagem da lista. Perguntas ficam. */
export function semAnuncioDaLista(texto: string): string {
  return texto
    .split(/\n{2,}/)
    .map((paragrafo) =>
      paragrafo
        .split(/(?<=[.!?…])\s+/)
        .filter((frase) => frase.includes("?") || !RE_ANUNCIO_LISTA.test(frase))
        .join(" ")
        .trim(),
    )
    .filter((p) => /\p{L}/u.test(p))
    .join("\n\n");
}

/** Separa a pergunta que fecha a mensagem do resto dela. */
export function separarPergunta(texto: string): { corpo: string; pergunta: string } {
  const m = /^(?:([\s\S]*[.!?…🙂])\s+)?(\p{Lu}[^?]*\?)$/u.exec(texto.trim());
  return m ? { corpo: m[1] ?? "", pergunta: m[2]! } : { corpo: texto, pergunta: "" };
}

const itens = (n: number) => (n === 1 ? "1 item" : `${n} itens`);

/** Quantos já chegaram de verdade ("não declaro IR" dispensa, mas não chega). */
const recebidos = (situacao: StatusItem[]) => situacao.filter((i) => i.ok && !i.dispensado).length;

/** Como o item aparece no pedido por partes: curto, sem perder o que evita refazer. */
const PEDIDO_CURTO: Record<string, string> = {
  irpf: "Seu Imposto de Renda (declaração e recibo)",
  conjuge_irpf: "Imposto de Renda do cônjuge (declaração e recibo)",
  matricula: "Matrícula do imóvel (pode ser a que você já tem)",
};
const pedidoCurto = (i: StatusItem) =>
  `${PEDIDO_CURTO[i.key] ?? i.rotulo}${i.pendencia ? `: ${i.pendencia}` : ""}`;

/** A lista inteira, do mais fácil ao mais demorado, um por linha. */
const listaEmLinhas = (faltam: StatusItem[]) => doMaisFacil(faltam).map((i) => `• ${pedidoCurto(i)}`).join("\n");

/** "Ou mandar aos poucos, começando só pelo RG": só para quem ainda não mandou a identidade. */
const ouAosPoucos = (faltam: StatusItem[]) =>
  faltam.some((i) => i.key === "identidade" && !i.pendencia)
    ? "Ou mandar aos poucos, começando só por uma foto do RG ou da CNH."
    : "Ou mandar um por vez.";

/**
 * Pedido de documentos pelo LINK (padrão): uma página com a lista do caso
 * dele. `comAndamento` = atendimento por IA: a mesma página mostra o andamento,
 * e a mensagem já traz a lista inteira, para ele separar tudo de uma vez se
 * quiser (owner, 27/12/2026). Quem prefere começa só pela identidade: nas
 * conversas de jul–dez/2026, ela foi o 1º envio de 25 em 30 clientes.
 */
export function msgLinkDocumentos(
  situacao: StatusItem[],
  url: string,
  comAndamento = false,
  /** Pergunta que a Heloísa fez nesta mensagem: vai no fim, para não se perder antes do link. */
  pergunta = "",
): string {
  const faltam = situacao.filter((i) => !i.ok);
  const chegou = recebidos(situacao);
  const lista = chegou
    ? `Por lá você vê o que já chegou e o que falta: ${faltam.length === 1 ? "é só mais 1 item" : `faltam ${itens(faltam.length)}`}.`
    : `A lista já está pronta para o seu caso, com ${itens(faltam.length)}.`;
  const abertura = `Este é o seu link para enviar os documentos:\n${url}`;
  if (!comAndamento) {
    return [
      abertura,
      `${lista} Dá para mandar aos poucos, pelo celular mesmo. Se preferir mandar por aqui, é só me dizer 🙂`,
    ].join("\n\n");
  }
  const varios = faltam.length > 1;
  return [
    abertura,
    faltam.length
      ? `${chegou ? "Para o seu caso, ainda falta:" : "Para o seu caso, a lista é esta:"}\n${listaEmLinhas(faltam)}`
      : null,
    [
      varios
        ? `Você pode juntar tudo e mandar de uma vez, em qualquer ordem: a página separa cada arquivo. Só não junte documentos diferentes em um PDF só. ${ouAosPoucos(faltam)}`
        : null,
      chegou ? null : "O que você já separou para outro banco também serve.",
    ]
      .filter(Boolean)
      .join(" ") || null,
    `${faltam.length ? "Se for mais fácil, pode mandar por aqui mesmo, nesta conversa. " : ""}É pelo link que você acompanha o andamento do seu pedido.${pergunta ? "" : " Qualquer dúvida, me chame por aqui 🙂"}`,
    pergunta || null,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** O cliente prefere o WhatsApp: aí sim a lista, numerada e curta. */
export function msgListaWhatsApp(situacao: StatusItem[], porPartes = false): string {
  const faltam = situacao.filter((i) => !i.ok);
  if (porPartes && faltam.length) {
    if (faltam.length === 1) {
      return `Falta só este: ${pedidoCurto(faltam[0]!)}.\n\nPode mandar aqui mesmo na conversa, em foto ou PDF 🙂`;
    }
    return [
      `${recebidos(situacao) ? "Para o seu caso, ainda falta:" : "Para o seu caso, a lista é esta:"}\n${listaEmLinhas(faltam)}`,
      `Você pode juntar tudo e mandar de uma vez aqui na conversa, em foto ou PDF e em qualquer ordem. Só não junte documentos diferentes em um PDF só. ${ouAosPoucos(faltam)}`,
      "Eu separo e confiro cada um, e te digo se ficou faltando alguma coisa 🙂",
    ].join("\n\n");
  }
  const lista = faltam
    .map((i, n) => `${n + 1}. ${i.pedido}${i.pendencia ? ` (${i.pendencia})` : ""}`)
    .join("\n");
  return [
    recebidos(situacao) ? "Para o seu caso, ainda faltam:" : "Para o seu caso, são estes:",
    lista,
    "Pode ser foto nítida ou PDF, na ordem que preferir e aos poucos.",
  ].join("\n\n");
}

/**
 * O pedido de documentos no jeito de quem responde pelo próprio número: o link
 * (ou só a lista, com `url` nulo), a lista do caso e como mandar. Sem emoji e
 * sem falar de "a página separa".
 */
export function msgDocumentosDoConsultor(situacao: StatusItem[], url: string | null, soLink = false): string {
  const faltam = situacao.filter((i) => !i.ok);
  const link = url ? `Este é o link para enviar os documentos:\n${url}` : "";
  if (soLink || !faltam.length) return link;
  const titulo = recebidos(situacao) ? "Para o seu caso, ainda falta:" : "Para o seu caso, a lista é esta:";
  const como = url
    ? "Pode mandar tudo junto ou aos poucos, pelo link ou aqui mesmo na conversa."
    : "Pode mandar tudo junto ou aos poucos, aqui mesmo na conversa.";
  return [link, `${titulo}\n${listaEmLinhas(faltam)}`, como].filter(Boolean).join("\n\n");
}

/** Pergunta de fim de etapa: quer adiantar a documentação? */
export function perguntaAdiantarDocumentos(antesDaReuniao: boolean): string {
  return antesDaReuniao
    ? "Para ganhar tempo, posso te mandar o link para enviar os documentos? Assim o consultor já chega na conversa com o seu caso estudado."
    : "Enquanto isso, posso te mandar o link para enviar os documentos? Assim a análise já pode começar.";
}

// ── Destino de um arquivo lido pela IA ───────────────────────────────────────

export const TIPOS_LIDOS = [
  "matricula",
  "escritura",
  "iptu",
  "identidade",
  "irpf_declaracao",
  "irpf_recibo",
  "irpf_completo",
  "extrato_bancario",
  "comprovante_renda",
  "certidao_estado_civil",
  "comprovante_residencia",
  "contrato_social",
  "extrato_pj",
  "declaracao_faturamento",
  "balanco_dre",
  "balancete",
  "saldo_devedor",
  "quitacao_loteadora",
  "foto_imovel",
  "outro",
] as const;
export type TipoLido = (typeof TIPOS_LIDOS)[number];

export const PESSOAS_LIDAS = ["titular", "conjuge", "outra", "nao_identificado"] as const;
export type PessoaLida = (typeof PESSOAS_LIDAS)[number];

/**
 * O que a IA pode reconhecer em cada item sem ser engano do cliente. Item fora
 * daqui não é conferido; "outro" (não reconhecido) nunca é tratado como engano.
 */
const ACEITA_NO_ITEM: Record<string, readonly TipoLido[]> = {
  matricula: ["matricula"],
  iptu: ["iptu"],
  identidade: ["identidade"],
  conjuge_identidade: ["identidade"],
  irpf: ["irpf_declaracao", "irpf_recibo", "irpf_completo"],
  conjuge_irpf: ["irpf_declaracao", "irpf_recibo", "irpf_completo"],
  // MEI usa a conta da empresa; o INSS chama o comprovante de "extrato".
  extratos_bancarios: ["extrato_bancario", "extrato_pj", "comprovante_renda"],
  conjuge_extratos: ["extrato_bancario", "extrato_pj", "comprovante_renda"],
  extrato_pj: ["extrato_pj", "extrato_bancario"],
  conjuge_extrato_pj: ["extrato_pj", "extrato_bancario"],
  holerites: ["comprovante_renda", "extrato_bancario"],
  conjuge_holerites: ["comprovante_renda", "extrato_bancario"],
  conjuge_proventos: ["comprovante_renda", "extrato_bancario"],
  contrato_social: ["contrato_social"],
  conjuge_contrato_social: ["contrato_social"],
  saldo_devedor: ["saldo_devedor", "extrato_bancario", "extrato_pj"],
};

const NOME_LIDO: Partial<Record<TipoLido, string>> = {
  matricula: "a matrícula do imóvel",
  escritura: "a escritura do imóvel",
  iptu: "o IPTU",
  identidade: "um RG ou CNH",
  irpf_declaracao: "a declaração de Imposto de Renda",
  irpf_recibo: "o recibo do Imposto de Renda",
  irpf_completo: "a declaração de Imposto de Renda",
  extrato_bancario: "um extrato bancário",
  extrato_pj: "um extrato da empresa",
  comprovante_renda: "um comprovante de renda",
  certidao_estado_civil: "uma certidão",
  comprovante_residencia: "um comprovante de residência",
  contrato_social: "o contrato social",
  declaracao_faturamento: "a declaração de faturamento",
  balanco_dre: "o balanço ou a DRE",
  balancete: "o balancete",
  saldo_devedor: "o saldo devedor",
  quitacao_loteadora: "a quitação do lote",
  foto_imovel: "uma foto do imóvel",
};

/** O arquivo posto no item `key` é claramente outro documento? Diz qual. */
export function documentoTrocado(key: string, tipoLido: string | null | undefined): string | null {
  const aceitos = ACEITA_NO_ITEM[key];
  const lido = tipoLido as TipoLido | null | undefined;
  if (!aceitos || !lido || aceitos.includes(lido)) return null;
  return NOME_LIDO[lido] ?? null;
}

/** Documentos que precisam estar no nome do cliente ou do cônjuge. */
const PESSOAIS: readonly TipoLido[] = [
  "identidade",
  "irpf_declaracao",
  "irpf_recibo",
  "irpf_completo",
  "extrato_bancario",
  "comprovante_renda",
];

/**
 * O arquivo é um documento pessoal de quem não é o cliente nem o cônjuge?
 * Devolve o nome que está nele. Fora da regra: documento do dono, quando o
 * imóvel é de familiar, e pedido em nome de empresa (os sócios são outros).
 */
export function nomeDeOutraPessoa(
  lido: {
    tipoLido: string | null | undefined;
    pessoa: string | null | undefined;
    nome: string | null | undefined;
    /** Documento da lista em que o arquivo está. */
    item?: string;
  },
  cliente: { nome: string; conjugeNome: string | null; imovelTitular?: string | null; tipoPessoa?: string | null },
): string | null {
  const nome = lido.nome?.trim();
  if (lido.pessoa !== "outra" || !nome || !(PESSOAIS as readonly string[]).includes(lido.tipoLido ?? "")) return null;
  if (cliente.tipoPessoa === "Pessoa Jurídica") return null;
  // Documento do cônjuge que não sabemos como se chama: não há com o que comparar.
  if (lido.item?.startsWith("conjuge_") && !cliente.conjugeNome) return null;
  if (lido.tipoLido === "identidade" && cliente.imovelTitular === "familiar") return null;
  // A leitura pode errar o nome (abreviação, sobrenome de casada).
  if (mesmoNome(nome, cliente.nome) || (cliente.conjugeNome && mesmoNome(nome, cliente.conjugeNome))) return null;
  return nome
    .toLowerCase()
    .split(/\s+/)
    .map((p) => (/^(d[aeo]s?|e)$/.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

type Destino = { tipo: string; categoria: CategoriaDoc; rotulo: string };

/** [do titular, do cônjuge] */
const DESTINOS: Partial<Record<TipoLido, [Destino, Destino?]>> = {
  matricula: [{ tipo: "matricula", categoria: "imovel", rotulo: "Matrícula do imóvel" }],
  iptu: [{ tipo: "iptu", categoria: "imovel", rotulo: "IPTU" }],
  identidade: [
    { tipo: "identidade", categoria: "titular", rotulo: "Documento de identificação" },
    { tipo: "conjuge_identidade", categoria: "conjuge", rotulo: "Documento de identificação do cônjuge" },
  ],
  irpf_declaracao: [
    { tipo: "irpf", categoria: "renda", rotulo: "Imposto de Renda — declaração" },
    { tipo: "conjuge_irpf", categoria: "conjuge", rotulo: "Imposto de Renda do cônjuge — declaração" },
  ],
  irpf_recibo: [
    { tipo: "irpf", categoria: "renda", rotulo: "Imposto de Renda — recibo de entrega" },
    { tipo: "conjuge_irpf", categoria: "conjuge", rotulo: "Imposto de Renda do cônjuge — recibo de entrega" },
  ],
  irpf_completo: [
    { tipo: "irpf", categoria: "renda", rotulo: "Imposto de Renda — declaração e recibo" },
    { tipo: "conjuge_irpf", categoria: "conjuge", rotulo: "Imposto de Renda do cônjuge — declaração e recibo" },
  ],
  extrato_bancario: [
    { tipo: "extratos_bancarios", categoria: "renda", rotulo: "Extratos bancários" },
    { tipo: "conjuge_extratos", categoria: "conjuge", rotulo: "Extratos bancários do cônjuge" },
  ],
  comprovante_renda: [
    { tipo: "holerites", categoria: "renda", rotulo: "Comprovante de renda" },
    { tipo: "conjuge_holerites", categoria: "conjuge", rotulo: "Comprovante de renda do cônjuge" },
  ],
  comprovante_residencia: [
    { tipo: "comprovante_residencia", categoria: "titular", rotulo: "Comprovante de residência" },
  ],
  contrato_social: [
    { tipo: "contrato_social", categoria: "renda", rotulo: "Contrato social" },
    { tipo: "conjuge_contrato_social", categoria: "conjuge", rotulo: "Contrato social da empresa do cônjuge" },
  ],
  extrato_pj: [
    { tipo: "extrato_pj", categoria: "renda", rotulo: "Extratos da empresa" },
    { tipo: "conjuge_extrato_pj", categoria: "conjuge", rotulo: "Extratos da empresa do cônjuge" },
  ],
  declaracao_faturamento: [
    { tipo: "declaracao_faturamento", categoria: "renda", rotulo: "Declaração de faturamento" },
    {
      tipo: "conjuge_declaracao_faturamento",
      categoria: "conjuge",
      rotulo: "Declaração de faturamento da empresa do cônjuge",
    },
  ],
  balanco_dre: [
    { tipo: "balanco_dre", categoria: "renda", rotulo: "Balanço ou DRE" },
    { tipo: "conjuge_balanco_dre", categoria: "conjuge", rotulo: "Balanço ou DRE da empresa do cônjuge" },
  ],
  balancete: [{ tipo: "balancete", categoria: "renda", rotulo: "Balancete" }],
  saldo_devedor: [{ tipo: "saldo_devedor", categoria: "imovel", rotulo: "Saldo devedor do financiamento" }],
  quitacao_loteadora: [{ tipo: "quitacao_loteadora", categoria: "imovel", rotulo: "Quitação com a loteadora" }],
  foto_imovel: [{ tipo: "fotos_imovel", categoria: "imovel", rotulo: "Foto do imóvel" }],
};

/**
 * Onde o arquivo entra nos documentos do lead (tipo = chave da lista).
 * Documento de pessoa não identificada vai para o titular — o consultor confere.
 * `null` = não reconhecido; fica em "Recebidos pelo WhatsApp".
 */
export function destinoDocumento(
  tipo: TipoLido,
  pessoa: PessoaLida,
  perfil: Pick<PerfilDocs, "estadoCivil" | "imovelTitular"> & {
    conjugeNome?: string | null;
    conjugeCompoeRenda?: boolean | null;
  } = { estadoCivil: null },
): Destino | null {
  if (tipo === "certidao_estado_civil") {
    const chave =
      { solteiro: "certidao_nascimento", divorciado: "certidao_averbada", viuvo: "certidao_averbada" }[
        normEstadoCivil(perfil.estadoCivil) as "solteiro" | "divorciado" | "viuvo"
      ] ?? "certidao_casamento";
    return { tipo: chave, categoria: "estado_civil", rotulo: "Certidão de estado civil" };
  }
  // Imóvel de familiar: identidade de outra pessoa é a do dono.
  if (tipo === "identidade" && pessoa === "outra" && perfil.imovelTitular === "familiar") {
    return { tipo: "proprietario_identidade", categoria: "imovel", rotulo: "Documento do dono do imóvel" };
  }
  const d = DESTINOS[tipo];
  if (!d) return null;
  // Casado, e o cadastro não tem o nome do cônjuge (o comum): o RG de outra
  // pessoa é o dele. Os de renda, só quando a renda dele entra no pedido.
  const civil = normEstadoCivil(perfil.estadoCivil);
  const deveSerOConjuge =
    pessoa === "outra" &&
    !perfil.conjugeNome &&
    (civil === "casado" || civil === "uniao") &&
    PESSOAIS.includes(tipo) &&
    (tipo === "identidade" || perfil.conjugeCompoeRenda === true);
  return ((pessoa === "conjuge" || deveSerOConjuge) && d[1]) || d[0];
}
