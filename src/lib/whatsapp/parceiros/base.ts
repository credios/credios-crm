// O que a Heloísa sabe responder a um parceiro. A IA só aponta o assunto da
// dúvida; o texto que sai é sempre este. Pergunta fora daqui vai para a equipe.
// Cada resposta se lê sozinha e também em sequência com outras duas. Pura.
//
// De onde vem cada fato: contrato v7 (cláusulas 1 e 2), prequal.ts,
// condominio/textos.ts, comissao-regras.ts e docs/plano-parceiros-heloisa.md
// (seção 2, definida pelo dono). Fato novo só com o ok dele.

import { DOCS_APROVACAO, SEM_IOF } from "@/lib/condominio/textos";
import { CARENCIAS } from "@/lib/condominio/simulacao";
import {
  comissaoDaOperacao,
  descreverRegra,
  pctDaComissao,
  TABELA_VIGENTE,
} from "@/lib/parceiros/comissao-regras";
import {
  PRAZO_CGI_DIAS_UTEIS,
  PRAZO_CONDOMINIO_DIAS_CORRIDOS,
} from "@/lib/portal-parceiro/contrato/modelo";
import { TIPOS_IMOVEL_PARCEIRO } from "@/lib/portal-parceiro/prequal";

import type { Produto } from "./tipos";

/** ["a","b","c"] vira "a, b e c". */
export function juntar(itens: readonly (string | number)[], ultimo = "e"): string {
  if (itens.length <= 1) return String(itens[0] ?? "");
  return `${itens.slice(0, -1).join(", ")} ${ultimo} ${itens[itens.length - 1]}`;
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "R$ 12 mil", "R$ 10,5 mil", "R$ 1,2 milhão"; fora disso, com centavos. */
export function reaisFalados(centavos: number): string {
  const reais = centavos / 100;
  const n = (v: number, casas: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
  if (reais >= 1_000_000 && reais % 10_000 === 0) {
    const mi = reais / 1_000_000;
    return `R$ ${n(mi, 2)} ${mi >= 2 ? "milhões" : "milhão"}`;
  }
  if (reais >= 1_000 && reais % 100 === 0) return `R$ ${n(reais / 1_000, 1)} mil`;
  const casas = centavos % 100 === 0 ? 0 : 2;
  return `R$ ${reais.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;
}

const TODOS: readonly Produto[] = ["CGI", "CONDOMINIO"];
const NO_PRODUTO: Record<Produto, string> = {
  CGI: "No crédito com garantia de imóvel",
  CONDOMINIO: "No crédito para condomínio",
};

// ── Comissão ────────────────────────────────────────────────────────────────

const VALOR_LIQUIDO_CURTO =
  "O cálculo é sobre o valor líquido da operação, já descontados tributos, tarifas, seguros e custos de registro.";

const MAX_CONTAS = 3;

/**
 * Quanto o parceiro recebe. Com valores, faz a conta de cada um; sem valores,
 * diz a regra. Sempre com a base de cálculo, porque a pessoa está fazendo conta.
 */
export function textoComissao(p: {
  produtos: readonly Produto[];
  valoresReais?: readonly number[];
  produtoDaConta?: Produto | null;
  /** A base de cálculo vem na resposta seguinte (`sobre_qual_valor`). */
  semBase?: boolean;
}): string {
  const produtos = p.produtoDaConta ? [p.produtoDaConta] : p.produtos.length ? p.produtos : TODOS;
  const valores = [...new Set(p.valoresReais ?? [])]
    .filter((v) => v >= 1_000 && v <= 1_000_000_000)
    .sort((a, b) => a - b)
    .slice(0, MAX_CONTAS);
  const base = p.semBase ? "" : VALOR_LIQUIDO_CURTO;
  if (valores.length === 0) {
    const regras = produtos.map((x) => `${NO_PRODUTO[x]}, a comissão é de ${descreverRegra(TABELA_VIGENTE[x])}.`);
    return [...regras, base].filter(Boolean).join(" ");
  }
  const linhas = produtos.map((x) => {
    const contas = valores.map((v, i) => {
      const centavos = Math.round(v * 100);
      const c = comissaoDaOperacao(TABELA_VIGENTE[x], centavos);
      const conta = `${pctDaComissao(c.bps)}, ou ${reaisFalados(c.valorCentavos)}`;
      return i === 0 ? `uma operação de ${reaisFalados(centavos)} paga ${conta}` : `em ${reaisFalados(centavos)}, são ${conta}`;
    });
    return `${NO_PRODUTO[x]}, ${contas.join("; ")}.`;
  });
  return `${linhas.join("\n\n")}\n\n${["O percentual vale para a operação inteira.", base].filter(Boolean).join(" ")}`;
}

// ── Assuntos ────────────────────────────────────────────────────────────────

const QUANDO: Record<Produto, string> = {
  CGI: `em até ${PRAZO_CGI_DIAS_UTEIS} dias úteis depois da liberação do crédito`,
  CONDOMINIO: `em até ${PRAZO_CONDOMINIO_DIAS_CORRIDOS} dias corridos depois que o condomínio assina o contrato de crédito`,
};

/** Terreno e casa entram com a condição da política (CLAUDE.md §16). */
const NOME_DO_IMOVEL: Record<string, string> = { Terreno: "terreno em condomínio" };
const imoveis = TIPOS_IMOVEL_PARCEIRO.filter((t) => !t.foraDaPolitica && t.label !== "Outro").map((t) => ({
  nome: NOME_DO_IMOVEL[t.label] ?? minuscula(t.label),
  ltv: t.ltv,
}));

function limitesDoImovel(): string {
  const porLtv = new Map<number, string[]>();
  for (const t of imoveis) porLtv.set(t.ltv, [...(porLtv.get(t.ltv) ?? []), t.nome]);
  const partes = [...porLtv]
    .sort(([a], [b]) => b - a)
    .map(([ltv, nomes]) => `${maiuscula(juntar(nomes))}: até ${Math.round(ltv * 100)}% do valor do imóvel.`);
  return `${partes.join("\n")}\nO valor final depende da análise de crédito.`;
}

export type ContextoResposta = {
  produtos: readonly Produto[];
  urlPrivacidade: string;
  urlPortal: string;
  /** Prazos do crédito para condomínio, em meses. */
  prazosCondominio: readonly number[];
};

type Assunto = {
  /** Como a IA reconhece o assunto. */
  quando: string;
  resposta: (c: ContextoResposta) => string;
};

export const ASSUNTOS = {
  comissao: {
    quando: "quanto o parceiro recebe, percentual, comissão, quanto dá em uma operação de tal valor",
    resposta: (c) => textoComissao({ produtos: c.produtos }),
  },
  sobre_qual_valor: {
    quando: "sobre qual valor o percentual é calculado, o que é valor líquido",
    resposta: () =>
      "O percentual é calculado sobre o valor líquido da operação. É o que o cliente recebe, já descontados tributos, tarifas, seguros, custos de registro e dívidas quitadas na própria operação.",
  },
  quando_recebe: {
    quando: "quando e como a comissão é paga, prazo de pagamento, PIX",
    resposta: (c) => {
      const produtos = c.produtos.length ? c.produtos : TODOS;
      return `${produtos.map((x) => `${NO_PRODUTO[x]}, a comissão é paga ${QUANDO[x]}.`).join(" ")} O pagamento é por PIX, e a chave você cadastra no portal.`;
    },
  },
  nota_fiscal: {
    quando: "nota fiscal da comissão",
    resposta: () =>
      "Quem tem CNPJ recebe depois de enviar a nota fiscal, pelo portal. Quem usa CPF não precisa enviar nota.",
  },
  cnpj_ou_cpf: {
    quando: "precisa de CNPJ, pode ser CPF, MEI, atividade do CNPJ",
    resposta: () =>
      "Para ser parceiro, o ideal é um CNPJ de prestação de serviço que já tenha a atividade de intermediação. Se você ainda não tem, pode começar com o CPF. Se o volume de operações se tornar considerável, vamos precisar de um CNPJ para a nota fiscal.",
  },
  quem_pode: {
    quando: "quem pode ser parceiro, exclusividade, vínculo, multa para sair",
    resposta: () =>
      "Aceitamos todos os tipos de parceiro, como corretores, imobiliárias, contadores, advogados, administradoras e síndicos profissionais. A parceria não exige exclusividade, e você pode sair quando quiser, sem multa.",
  },
  // Publicado em credios.com.br/parceiros ("sem meta mínima, sem custo para participar").
  custo_para_participar: {
    quando: "se paga para ser parceiro, taxa de adesão, mensalidade, meta mínima de indicações",
    resposta: () => "Não há custo para participar, nem meta mínima. Você indica quando fizer sentido para o seu cliente.",
  },
  o_que_nao_pode: {
    quando: "cobrar do cliente, prometer aprovação ou taxa ao cliente, usar a marca",
    resposta: () =>
      "O parceiro não cobra nada do cliente e não promete aprovação, taxa ou prazo. O que você recebe é a comissão paga pela Credios.",
  },
  validade_da_indicacao: {
    quando: "por quanto tempo a indicação vale",
    resposta: () =>
      "A indicação vale durante todo o atendimento. Se ela for encerrada sem operação, perde a validade 90 dias depois.",
  },
  cliente_ja_na_credios: {
    quando: "o cliente já estava na Credios ou foi indicado por duas pessoas",
    resposta: () =>
      "Vale a primeira indicação registrada. Se o cliente já tem outra indicação ou um atendimento em andamento na Credios, o portal avisa na hora do cadastro.",
  },
  acompanhar: {
    quando: "como o parceiro acompanha o cliente que indicou",
    resposta: () =>
      "Você acompanha cada etapa pelo portal. Também chega um e-mail quando a operação entra em análise e quando sai o resultado.",
  },
  quem_fala_com_o_cliente: {
    quando: "quem atende o cliente indicado, se o cliente recebe robô",
    resposta: () =>
      "Uma pessoa da equipe da Credios fala com o seu cliente em até 1 dia útil. Cliente indicado por parceiro não recebe mensagem automática.",
  },
  como_indicar: {
    quando: "como indicar ou cadastrar um cliente, onde fica o portal, mandar dados de um cliente para cadastrar",
    resposta: (c) =>
      `As indicações são feitas só pelo portal, depois da assinatura do contrato: ${c.urlPortal}\n\nVocê preenche os dados do cliente, e a nossa equipe fala com ele.`,
  },
  simular: {
    quando: "como simular para um cliente",
    resposta: () => "No portal você simula os dois produtos e baixa o resultado em PDF para mostrar ao cliente.",
  },
  taxa: {
    quando: "taxa de juros, parcela, custo do crédito para o cliente",
    resposta: () =>
      "Taxa e parcela dependem da análise de cada caso, então não passo por aqui. No portal você faz uma simulação indicativa para mostrar ao cliente.",
  },
  cgi_o_que_e: {
    quando: "o que é o crédito com garantia de imóvel, quem empresta, valor mínimo e máximo",
    resposta: () =>
      "No crédito com garantia de imóvel, o cliente usa um imóvel para conseguir de R$ 100 mil a R$ 20 milhões. A Credios compara condições de mais de 30 instituições em um só atendimento. Quem aprova é a instituição.",
  },
  cgi_quanto_do_imovel: {
    quando: "quanto do valor do imóvel pode virar crédito",
    resposta: () => limitesDoImovel(),
  },
  cgi_imoveis: {
    quando: "quais imóveis são aceitos, imóvel rural, terreno",
    resposta: () => `Aceitamos ${juntar(imoveis.map((t) => t.nome))}. Imóvel rural não é aceito, nem terreno fora de condomínio ou com dívida na loteadora.`,
  },
  cgi_saldo_devedor: {
    quando: "imóvel financiado ou com saldo devedor",
    resposta: () =>
      "O imóvel pode ter saldo devedor, se ele estiver abaixo da metade do valor do imóvel. Parte do novo crédito quita o financiamento atual.",
  },
  cgi_prazo: {
    quando: "quanto tempo leva o crédito com garantia de imóvel",
    resposta: () =>
      "No crédito com garantia de imóvel, a análise costuma levar cerca de 7 dias corridos com a documentação completa. O processo inteiro leva de 20 a 40 dias úteis. É uma média, não uma promessa.",
  },
  cgi_documentos: {
    quando: "documentos do cliente no crédito com garantia de imóvel",
    resposta: () =>
      "Do seu cliente, pedimos para começar documento de identidade, imposto de renda, extratos bancários, matrícula do imóvel e capa do IPTU. A nossa equipe fala direto com ele.",
  },
  condominio_o_que_e: {
    quando: "o que é o crédito para condomínio, para que serve",
    resposta: () =>
      "O crédito para condomínio serve para o que ele precisa pagar agora e prefere parcelar, como obras e equipamentos. O dinheiro vai direto para a conta do condomínio. Atendemos condomínios desde 2019, com mais de 200 operações.",
  },
  condominio_quem_empresta: {
    quando: "quem empresta para o condomínio, quais bancos, de onde vem o dinheiro",
    resposta: () =>
      "O crédito para condomínio é da própria Credios. A análise, o contrato e a liberação são feitos direto com a gente.",
  },
  condominio_garantia: {
    quando: "garantia, aval ou CPF do síndico no crédito para condomínio",
    resposta: () =>
      "O crédito para condomínio não precisa de garantia nem de aval do síndico. A análise é do condomínio, e o CPF do síndico não é consultado.",
  },
  condominio_prazos: {
    quando: "prazos, parcelas e carência do crédito para condomínio",
    resposta: (c) =>
      `O condomínio paga em ${juntar(c.prazosCondominio, "ou")} meses, com parcelas fixas. A primeira parcela pode vencer ${juntar(CARENCIAS, "ou")} dias depois da liberação.`,
  },
  condominio_iof: {
    quando: "IOF ou imposto no crédito para condomínio",
    resposta: () => SEM_IOF,
  },
  condominio_assembleia: {
    quando: "assembleia, ata, aprovação dos moradores",
    resposta: () =>
      "A Credios analisa primeiro, e depois a assembleia aprova. Entregamos o resumo da proposta e um modelo de ata para ajudar o síndico.",
  },
  condominio_documentos: {
    quando: "documentos do condomínio",
    resposta: () =>
      `Para a análise do condomínio, pedimos: ${DOCS_APROVACAO.map((d) => minuscula(d.nome)).join("; ")}. As atas vêm depois da aprovação.`,
  },
  credios: {
    quando: "quem é a Credios, há quanto tempo existe, onde fica",
    resposta: () =>
      "A Credios fica em Blumenau, Santa Catarina, e trabalha com crédito há mais de 7 anos. Já foram mais de R$ 150 milhões em crédito.",
  },
  e_a_credios_mesmo: {
    quando: "desconfia de golpe, quer confirmar que é a Credios",
    resposta: () =>
      "Vale conferir mesmo. Os números oficiais da Credios estão em credios.com.br/e-a-credios. Por aqui eu nunca peço senha nem código.",
  },
  heloisa: {
    quando: "pergunta se é robô, pessoa ou inteligência artificial",
    resposta: () => "Sou a assistente virtual da Credios. Se preferir falar com uma pessoa da equipe, é só me dizer.",
  },
  uso_dos_dados: {
    quando: "para que servem os dados, privacidade, LGPD",
    resposta: (c) =>
      `Os seus dados são usados só para o cadastro e o contrato de parceria. A política de privacidade está em ${c.urlPrivacidade}`,
  },
} satisfies Record<string, Assunto>;

export type Assuntos = keyof typeof ASSUNTOS;
export const NOMES_DOS_ASSUNTOS = Object.keys(ASSUNTOS) as Assuntos[];

export function assunto(a: Assuntos): Assunto {
  return ASSUNTOS[a];
}

/** A base inteira, para a IA saber o que cada assunto cobre. */
export function baseDeConhecimento(c: ContextoResposta): string {
  return NOMES_DOS_ASSUNTOS.map((nome) => {
    const a = assunto(nome);
    return `- ${nome} (${a.quando}): ${a.resposta(c).replace(/\s+/g, " ")}`;
  }).join("\n");
}

