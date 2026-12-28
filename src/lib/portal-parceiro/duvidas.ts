// Dúvidas frequentes do portal (/portal-parceiro/duvidas). Fonte única.
//
// Regras para mexer aqui:
//  - toda resposta vem de texto que já existe no repositório, citado no
//    comentário. Sem fonte, a pergunta não entra: ela vai para o dono;
//  - percentual de comissão sai de comissao-regras.ts e só com login
//    (`remuneracao` nula = página aberta);
//  - condomínio é crédito próprio da Credios: nada de banco, financiador, fundo
//    ou "melhor proposta" (CLAUDE.md §14; teste em portal-duvidas.test.ts).
//
// Módulo puro, lido só no servidor: a página manda as respostas prontas.

import { CARENCIAS } from "@/lib/condominio/simulacao";
import { FINALIDADES_CONDOMINIO } from "@/lib/condominio/constants";
import {
  DOCS_APROVACAO,
  DOCS_ASSINATURA,
  ORDEM_DOS_DOCUMENTOS,
  SEM_IOF,
  SOBRE_A_ASSEMBLEIA,
} from "@/lib/condominio/textos";
import { listaDocumentos } from "@/lib/documentos/lista";
import { descreverRegra, type RegraComissao } from "@/lib/parceiros/comissao-regras";

import {
  PRAZO_CGI_DIAS_UTEIS,
  PRAZO_CONDOMINIO_DIAS_CORRIDOS,
  type ProdutoContrato,
} from "./contrato/modelo";
import { TIPOS_IMOVEL_PARCEIRO } from "./prequal";
import { produtoNaFrase } from "./produtos-texto";
import { ETAPA_META, ETAPAS_FUNIL } from "./status";

export type Duvida = {
  /** Vai no endereço (#id): não mude depois de publicado. */
  id: string;
  pergunta: string;
  /** Um parágrafo por item. */
  resposta: string[];
  lista?: { itens: string[]; depois?: string };
  link?: { href: string; texto: string };
};

export type GrupoDuvidas = { id: string; titulo: string; duvidas: Duvida[] };

export type ContextoDuvidas = {
  /**
   * Quanto o parceiro logado recebe em cada produto dele. Null = página aberta,
   * sem login: nenhum percentual de comissão aparece.
   */
  remuneracao: { produto: ProdutoContrato; regra: RegraComissao | null }[] | null;
  /** Prazos do crédito para condomínio, em meses, como o admin configurou. */
  prazosCondominio: readonly number[];
};

// ───────────────────────── cláusula 2 do contrato ─────────────────────────
// Também nas boas-vindas e em Comissões.

export const VALOR_LIQUIDO =
  "O percentual é aplicado sobre o valor líquido da operação: o que é depositado para o cliente, já descontados tributos, tarifas, seguros, custos de registro, demais encargos da liberação e dívidas quitadas na própria operação.";

export const QUANDO_RECEBE: Record<ProdutoContrato, string> = {
  CGI: `Em até ${PRAZO_CGI_DIAS_UTEIS} dias úteis depois da liberação do crédito.`,
  CONDOMINIO: `Em até ${PRAZO_CONDOMINIO_DIAS_CORRIDOS} dias corridos depois que o condomínio assina o contrato de crédito, de uma só vez.`,
};

export const NOTA_FISCAL =
  "Quem tem CNPJ recebe depois de enviar a nota fiscal. Se ela chegar depois do início do prazo, o prazo conta a partir do recebimento dela.";

// ───────────────────────── ajudas de texto ─────────────────────────

/** ["a","b","c"] → "a, b e c" */
function juntar(itens: readonly (string | number)[], ultimo = "e"): string {
  if (itens.length <= 1) return String(itens[0] ?? "");
  return `${itens.slice(0, -1).join(", ")} ${ultimo} ${itens[itens.length - 1]}`;
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const imoveisAceitos = TIPOS_IMOVEL_PARCEIRO.filter((t) => !t.foraDaPolitica && t.label !== "Outro").map(
  // Terreno só dentro de condomínio (política de imóvel, CLAUDE.md §16).
  (t) => ({ ltv: t.ltv, nome: t.label === "Terreno" ? "terreno em condomínio" : minuscula(t.label) }),
);

/** "60% para apartamento e casa de condomínio", do maior para o menor. */
function limitesDoImovel(): string[] {
  const porLtv = new Map<number, string[]>();
  for (const t of imoveisAceitos) porLtv.set(t.ltv, [...(porLtv.get(t.ltv) ?? []), t.nome]);
  return [...porLtv]
    .sort(([a], [b]) => b - a)
    .map(([ltv, tipos]) => `${maiuscula(juntar(tipos))}: até ${Math.round(ltv * 100)}% do valor do imóvel.`);
}

/** O começo da lista de documentos do cliente, sem o "seu" de quem fala com ele. */
function documentosDoImovel(): string[] {
  return listaDocumentos({ estadoCivil: null, conjugeCompoeRenda: null })
    .filter((i) => i.fase === "inicial")
    .map((i) => maiuscula(i.rotulo.replace(/^Seus? /, "")));
}

// ───────────────────────── perguntas ─────────────────────────

function parceria({ remuneracao }: ContextoDuvidas): Duvida[] {
  const logado = remuneracao !== null;
  return [
    {
      // Plano da Heloísa, seção 2 ("todos os tipos de parceiro"); os exemplos são
      // PARCEIRO_SEGMENTO_LABEL (parceiros/constants.ts). Exclusividade: cláusula 5.1.
      id: "quem-pode-ser-parceiro",
      pergunta: "Quem pode ser parceiro?",
      resposta: [
        "Aceitamos todos os tipos de parceiro: corretores de imóveis, imobiliárias, contadores, advogados, assessores de investimentos, correspondentes bancários, administradoras de condomínios, síndicos profissionais e outros profissionais que atendem esse público.",
        "A parceria não exige exclusividade e não cria vínculo de emprego.",
      ],
    },
    {
      // Plano da Heloísa, seção 2 (CNPJ e CPF, definido pelo dono); cláusula 1.5 da v7.
      id: "cnpj-ou-cpf",
      pergunta: "Preciso ter CNPJ ou posso usar o CPF?",
      resposta: [
        "O ideal é um CNPJ de prestação de serviço que já tenha a atividade de intermediação. Se você ainda não tem, pode começar com o CPF.",
        "Se o volume de operações se tornar considerável, vamos pedir um CNPJ para a emissão de nota fiscal.",
      ],
    },
    {
      // comissao-regras.ts e contrato do parceiro; sem login, só onde encontrar.
      id: "quanto-recebo",
      pergunta: "Quanto eu recebo?",
      resposta: logado
        ? [
            ...remuneracao.map((r) =>
              r.regra
                ? `No ${produtoNaFrase(r.produto)}: ${descreverRegra(r.regra)}.${r.regra.tipo === "faixas" ? " O percentual da faixa vale para a operação inteira, e não só para o que passa do limite." : ""}`
                : `No ${produtoNaFrase(r.produto)}: estamos conferindo o percentual do seu contrato. Fale com a gente para confirmar.`,
            ),
            "Vale o percentual do contrato em vigor na data em que você cadastrou o cliente. Ele só muda com um contrato novo, aceito por você.",
          ]
        : [
            "Você recebe um percentual sobre o valor de cada operação concluída. O percentual de cada produto está no contrato de parceria, que você lê antes de assinar, e aparece aqui depois que você entra no portal.",
          ],
      ...(logado
        ? { link: { href: "/portal-parceiro/boas-vindas#remuneracao", texto: "Ver exemplos em reais" } }
        : {}),
    },
    {
      // Cláusula 2 do contrato (valor líquido).
      id: "sobre-qual-valor",
      pergunta: "O percentual é calculado sobre qual valor?",
      resposta: [VALOR_LIQUIDO],
    },
    {
      // Cláusula 2 do contrato: prazos, operação não concluída, devolução no condomínio.
      id: "quando-recebo",
      pergunta: "Quando eu recebo?",
      resposta: [
        `No crédito com garantia de imóvel: ${minuscula(QUANDO_RECEBE.CGI)}`,
        `No crédito para condomínio: ${minuscula(QUANDO_RECEBE.CONDOMINIO)} Se o crédito não chegar a ser liberado, a comissão é devolvida ou descontada das próximas.`,
        "O pagamento é feito por PIX, para uma conta em seu nome. Operação que não é concluída não gera comissão.",
      ],
      ...(logado ? { link: { href: "/portal-parceiro/comissoes", texto: "Ver minhas comissões" } } : {}),
    },
    {
      // Cláusula 2 do contrato (nota fiscal) e a tela de Comissões (formatos e tamanho).
      id: "nota-fiscal",
      pergunta: "Preciso emitir nota fiscal?",
      resposta: [
        `${NOTA_FISCAL} Quem usa CPF não precisa enviar nota.`,
        "Você envia a nota pelo portal, em Comissões, em PDF, PNG ou JPG de até 4 MB.",
      ],
    },
    {
      // Cláusula 1.3 do contrato (validade da indicação) e 6.2 (fim da parceria).
      id: "validade-da-indicacao",
      pergunta: "Por quanto tempo a minha indicação vale?",
      resposta: [
        "Ela vale durante todo o atendimento. Se for encerrada sem operação, perde a validade 90 dias depois.",
        "Se a parceria terminar, você continua recebendo a comissão das indicações já registradas que virarem operação concluída.",
      ],
    },
    {
      // Cláusula 1.3 do contrato e buscarDuplicado (indicacoes.ts).
      id: "cliente-ja-na-credios",
      pergunta: "E se o cliente já estava na Credios?",
      resposta: [
        "Vale a indicação de cliente que, na data do cadastro, não tenha outra indicação nem atendimento em andamento na Credios. Se o mesmo cliente for indicado mais de uma vez, vale a primeira.",
        "O portal confere isso na hora e avisa se não for possível registrar. Se achar que é engano, fale com a gente.",
      ],
    },
    {
      // status.ts (etapas públicas) e avisos.ts (três avisos por e-mail).
      id: "como-acompanho",
      pergunta: "Como acompanho os meus clientes?",
      resposta: [
        `Em Meus clientes você vê a etapa de cada um: ${juntar(ETAPAS_FUNIL.map((e) => minuscula(ETAPA_META[e].label)))}.`,
        "Você também recebe um e-mail quando a operação entra em análise de crédito e quando sai o resultado.",
      ],
      ...(logado ? { link: { href: "/portal-parceiro/clientes", texto: "Ver meus clientes" } } : {}),
    },
    {
      // produtos.ts (aceitaContatoAutomatizado, decisão do dono) e status.ts (1 dia útil).
      id: "quem-fala-com-o-cliente",
      pergunta: "Quem fala com o meu cliente?",
      resposta: [
        "Uma pessoa da equipe da Credios, em até 1 dia útil. Cliente indicado por parceiro não recebe mensagem automática.",
      ],
    },
  ];
}

function garantiaDeImovel(): Duvida[] {
  return [
    {
      // whatsapp/heloisa.ts, fatos aprovados pelo dono (Garantia); plano, seção 2 (30 instituições).
      id: "o-que-e-garantia-de-imovel",
      pergunta: "O que é o crédito com garantia de imóvel?",
      resposta: [
        "O cliente usa um imóvel como garantia para conseguir crédito. A taxa costuma ser menor do que a de um crédito sem garantia, justamente porque há um imóvel em garantia.",
        "A Credios compara condições de mais de 30 instituições em um só atendimento. Quem aprova e define as condições é a instituição.",
      ],
    },
    {
      // Plano da Heloísa, seção 2 (definido pelo dono).
      id: "valor-minimo-e-maximo",
      pergunta: "Qual é o valor mínimo e o máximo?",
      resposta: ["De R$ 100 mil a R$ 20 milhões."],
    },
    {
      // prequal.ts (percentual por tipo de imóvel).
      id: "quanto-do-imovel-vira-credito",
      pergunta: "Quanto do valor do imóvel pode virar crédito?",
      resposta: ["Depende do tipo do imóvel:"],
      lista: { itens: limitesDoImovel(), depois: "O valor final depende da análise de crédito." },
    },
    {
      // prequal.ts (tipos aceitos; rural fora da política) e CLAUDE.md §16 (terreno).
      id: "tipos-de-imovel",
      pergunta: "Quais imóveis são aceitos?",
      resposta: [
        `${maiuscula(juntar(imoveisAceitos.map((t) => t.nome)))}.`,
        "Imóvel rural não é aceito, nem terreno fora de condomínio ou com dívida na loteadora.",
        "Se for de outro tipo, escolha “Outro” ao cadastrar o cliente e conte o caso nas observações.",
      ],
    },
    {
      // whatsapp/heloisa.ts, fatos aprovados pelo dono (Imóvel financiado); mesma regra em prequal.ts.
      id: "imovel-com-saldo-devedor",
      pergunta: "O imóvel pode ter saldo devedor?",
      resposta: [
        "Pode, se o saldo devedor estiver abaixo da metade do valor do imóvel. Parte do novo crédito quita o financiamento atual, e o restante fica livre para o cliente usar.",
      ],
    },
    {
      // documentos/lista.ts (fase inicial, perfil sem detalhes).
      id: "documentos-garantia-de-imovel",
      pergunta: "Quais documentos o cliente precisa ter?",
      resposta: ["Para começar a análise:"],
      lista: {
        itens: documentosDoImovel(),
        depois:
          "Conforme o caso, pedimos outros, como holerites, contrato social da empresa ou documento do cônjuge. Nossa equipe pede tudo direto ao cliente.",
      },
    },
    {
      // Plano da Heloísa, seção 2, e whatsapp/heloisa.ts (Prazo).
      id: "prazo-garantia-de-imovel",
      pergunta: "Quanto tempo leva?",
      resposta: [
        "Com a documentação completa, a aprovação do crédito costuma sair em cerca de 7 dias corridos. O processo inteiro, até o dinheiro na conta, leva em média de 20 a 40 dias úteis. O que mais pesa é a documentação do imóvel.",
        "É uma média, não uma promessa.",
      ],
    },
    {
      // whatsapp/heloisa.ts, fatos aprovados pelo dono (Garantia).
      id: "uso-do-imovel",
      pergunta: "O cliente pode continuar usando o imóvel?",
      resposta: [
        "Sim. O imóvel fica em garantia, e o cliente continua morando, usando ou alugando normalmente. Se as parcelas deixarem de ser pagas, a instituição pode retomar o imóvel.",
      ],
    },
  ];
}

function condominio({ prazosCondominio }: ContextoDuvidas): Duvida[] {
  const finalidades = FINALIDADES_CONDOMINIO.filter((f) => f !== "Outro");
  return [
    {
      // condominio/constants.ts (finalidades); plano, seção 2 (crédito próprio, desde 2019, 200 operações).
      id: "para-que-serve-condominio",
      pergunta: "Para que serve o crédito para condomínio?",
      resposta: ["Para o que o condomínio precisa pagar agora e prefere parcelar. Os usos mais comuns:"],
      lista: {
        itens: finalidades,
        depois:
          "O crédito é da própria Credios, que atende condomínios desde 2019 e já fez mais de 200 operações.",
      },
    },
    {
      // Plano da Heloísa, seção 2 (o que se pode dizer de cada produto).
      id: "garantia-ou-aval-condominio",
      pergunta: "O condomínio precisa dar garantia ou aval?",
      resposta: ["Não. É sem garantia e sem aval do síndico."],
    },
    {
      // Plano da Heloísa, seção 2.
      id: "cpf-do-sindico",
      pergunta: "O CPF do síndico é consultado?",
      resposta: ["Não. A análise é do condomínio, e o CPF do síndico não é consultado."],
    },
    {
      // condominio/simulacao.ts (prazos e carências).
      id: "prazos-e-carencia-condominio",
      pergunta: "Quais são os prazos e a carência?",
      resposta: [
        `O pagamento pode ser feito em ${juntar(prazosCondominio, "ou")} meses, com parcelas fixas.`,
        `A primeira parcela pode vencer ${juntar(CARENCIAS, "ou")} dias depois da liberação do crédito.`,
      ],
    },
    {
      // condominio/textos.ts (assembleia e ordem dos documentos); plano, seção 2 (resumo e modelo de ata).
      id: "assembleia-e-ata",
      pergunta: "Precisa de assembleia?",
      resposta: [
        ORDEM_DOS_DOCUMENTOS.replace(
          "Com a aprovação, você convoca a assembleia e junta as 2 atas.",
          "Com a aprovação, o síndico convoca a assembleia e junta as 2 atas.",
        ),
        SOBRE_A_ASSEMBLEIA,
        "A Credios entrega o resumo da proposta e um modelo de ata para facilitar.",
      ],
    },
    {
      // condominio/textos.ts (DOCS_APROVACAO).
      id: "documentos-para-aprovar-condominio",
      pergunta: "Quais documentos são necessários para aprovar?",
      resposta: ["Para a Credios analisar o condomínio:"],
      lista: { itens: DOCS_APROVACAO.map((d) => `${d.nome}. ${d.detalhe}`) },
    },
    {
      // condominio/textos.ts (DOCS_ASSINATURA).
      id: "documentos-para-assinar-condominio",
      pergunta: "E para assinar o contrato?",
      resposta: ["Depois da aprovação, faltam só duas atas:"],
      lista: { itens: DOCS_ASSINATURA.map((d) => `${d.nome}. ${d.detalhe}`) },
    },
    {
      // Plano da Heloísa, seções 2 e 5 ("direto na conta do condomínio").
      id: "conta-do-condominio",
      pergunta: "Em qual conta o dinheiro entra?",
      resposta: ["Direto na conta do condomínio."],
    },
    {
      // condominio/textos.ts (SEM_IOF). Nunca "isento".
      id: "iof-condominio",
      pergunta: "Tem IOF?",
      resposta: [SEM_IOF],
    },
  ];
}

export function gruposDeDuvidas(contexto: ContextoDuvidas): GrupoDuvidas[] {
  return [
    { id: "parceria", titulo: "Parceria", duvidas: parceria(contexto) },
    {
      id: "garantia-de-imovel",
      titulo: "Crédito com garantia de imóvel",
      duvidas: garantiaDeImovel(),
    },
    { id: "condominio", titulo: "Crédito para condomínio", duvidas: condominio(contexto) },
  ];
}

/** Tudo o que a pessoa lê numa dúvida (busca e testes). */
export function textoDaDuvida(d: Duvida): string {
  return [d.pergunta, ...d.resposta, ...(d.lista?.itens ?? []), d.lista?.depois ?? "", d.link?.texto ?? ""]
    .join("\n")
    .trim();
}
