/**
 * Montagem do pedido de "Novo lead" (formulário manual, plano de design 3.8).
 *
 * Lógica pura, sem React nem banco: define quem atende o lead (a regra do
 * §6.3 do CLAUDE.md: o padrão é quem está criando), converte o que a tela
 * guarda (valores em centavos) para o contrato de `POST /api/leads` e traduz
 * erros de validação com o nome do campo como aparece na tela.
 */
import { limparDocumento } from "@/lib/formatters/cpf-cnpj";

export type PerfilCriador = "admin" | "gerente" | "consultor" | "marketing";

/** Valor do campo "Quem atende": "eu", "regras" ou o id de outro consultor. */
export const QUEM_ATENDE_EU = "eu";
export const QUEM_ATENDE_REGRAS = "regras";

/** Parceiro "nenhum" no select (o campo vazio não cabe como valor de item). */
export const SEM_PARCEIRO = "__none__";

/**
 * `consultorId` que vai no pedido.
 *
 * - consultor: sempre ele mesmo (o campo nem aparece; a API recusa outro);
 * - admin e gerente: "Eu" (padrão) manda o próprio id; "Distribuir pelas regras
 *   de roteamento" manda vazio, e o servidor aplica as regras; outra pessoa
 *   manda o id dela.
 */
export function consultorIdParaEnvio(entrada: {
  perfil: PerfilCriador;
  userId: string;
  quemAtende?: string | null;
}): string | null {
  if (entrada.perfil === "consultor") return entrada.userId;
  const escolha = entrada.quemAtende || QUEM_ATENDE_EU;
  if (escolha === QUEM_ATENDE_EU) return entrada.userId;
  if (escolha === QUEM_ATENDE_REGRAS) return null;
  return escolha;
}

export type OpcaoQuemAtende = { valor: string; rotulo: string };

/** Opções do select "Quem atende": Eu (Nome), regras de roteamento, depois os outros. */
export function opcoesQuemAtende(
  userId: string,
  nomeDoUsuario: string,
  consultores: { id: string; nome: string }[],
): OpcaoQuemAtende[] {
  return [
    { valor: QUEM_ATENDE_EU, rotulo: `Eu (${nomeDoUsuario})` },
    ...consultores
      .filter((c) => c.id !== userId)
      .map((c) => ({ valor: c.id, rotulo: c.nome })),
    { valor: QUEM_ATENDE_REGRAS, rotulo: "Distribuir pelas regras de roteamento" },
  ];
}

const vazioParaNulo = (v: string | null | undefined): string | null => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};

export type ValoresLeadCgi = {
  nome: string;
  cpf?: string;
  estadoCivil?: string;
  ocupacao?: string;
  /** Centavos (campo de dinheiro). */
  rendaMensal?: number | null;
  whatsapp: string;
  email?: string;
  cidade?: string;
  estado?: string;
  objetivoCredito?: string;
  tipoImovel?: string;
  tipoImovelDetalhes?: string;
  situacaoImovel?: string;
  tipoPessoa?: string;
  valorImovel?: number | null;
  saldoDevedor?: number | null;
  valorCredito?: number | null;
  quemAtende?: string;
  parceiroId?: string;
  origem?: string;
};

type Contexto = { perfil: PerfilCriador; userId: string };

function parceiroParaEnvio(parceiroId: string | undefined): string | null {
  return parceiroId && parceiroId !== SEM_PARCEIRO ? parceiroId : null;
}

/** Corpo de `POST /api/leads` para o crédito com garantia de imóvel. */
export function montarPayloadCgi(v: ValoresLeadCgi, ctx: Contexto) {
  return {
    nome: v.nome,
    cpf: vazioParaNulo(v.cpf) ? limparDocumento(v.cpf) : null,
    estadoCivil: vazioParaNulo(v.estadoCivil),
    ocupacao: vazioParaNulo(v.ocupacao),
    rendaMensalCentavos: v.rendaMensal ?? null,
    whatsapp: v.whatsapp.trim(),
    email: vazioParaNulo(v.email),
    cidade: vazioParaNulo(v.cidade),
    estado: vazioParaNulo(v.estado),
    objetivoCredito: vazioParaNulo(v.objetivoCredito),
    tipoImovel: vazioParaNulo(v.tipoImovel),
    // O esclarecimento só vai junto se o tipo for Terreno ou Outro.
    tipoImovelDetalhes:
      v.tipoImovel === "Terreno" || v.tipoImovel === "Outro"
        ? vazioParaNulo(v.tipoImovelDetalhes)
        : null,
    situacaoImovel: vazioParaNulo(v.situacaoImovel),
    tipoPessoa: vazioParaNulo(v.tipoPessoa),
    valorImovelCentavos: v.valorImovel ?? null,
    // Saldo devedor só faz sentido com o imóvel financiado; senão vai nulo
    // para não gravar dado órfão.
    saldoDevedorCentavos: v.situacaoImovel === "Financiado" ? (v.saldoDevedor ?? null) : null,
    valorCreditoCentavos: v.valorCredito ?? null,
    consultorId: consultorIdParaEnvio({ ...ctx, quemAtende: v.quemAtende }),
    parceiroId: parceiroParaEnvio(v.parceiroId),
    origem: vazioParaNulo(v.origem) ?? "Manual",
  };
}

export type ValoresLeadCondominio = {
  nome: string;
  cnpj?: string;
  administradora?: string;
  numUnidades?: string;
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  estado?: string;
  sindicoNome?: string;
  whatsapp: string;
  email?: string;
  /** "true", "false" ou vazio. */
  sindicoProfissional?: string;
  valorCredito?: number | null;
  finalidade?: string;
  finalidadeDetalhes?: string;
  prazoDesejadoMeses?: string;
  arrecadacaoMensal?: number | null;
  /** Percentual digitado ("12,5"). */
  inadimplenciaPct?: string;
  assembleiaStatus?: string;
  quemAtende?: string;
  parceiroId?: string;
  origem?: string;
};

function inteiroOuNulo(v: string | undefined): number | null {
  const t = (v ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Corpo de `POST /api/leads` para o crédito de condomínio. */
export function montarPayloadCondominio(v: ValoresLeadCondominio, ctx: Contexto) {
  const inad = vazioParaNulo(v.inadimplenciaPct)
    ? Number((v.inadimplenciaPct ?? "").replace(",", "."))
    : null;
  return {
    produto: "CONDOMINIO",
    nome: v.nome,
    whatsapp: v.whatsapp.trim(),
    email: vazioParaNulo(v.email),
    cidade: vazioParaNulo(v.cidade),
    estado: vazioParaNulo(v.estado),
    tipoPessoa: "Pessoa Jurídica",
    valorCreditoCentavos: v.valorCredito ?? null,
    objetivoCredito: vazioParaNulo(v.finalidade),
    consultorId: consultorIdParaEnvio({ ...ctx, quemAtende: v.quemAtende }),
    parceiroId: parceiroParaEnvio(v.parceiroId),
    origem: vazioParaNulo(v.origem) ?? "Manual",
    condominio: {
      cnpj: vazioParaNulo(v.cnpj),
      cep: vazioParaNulo(v.cep),
      logradouro: vazioParaNulo(v.logradouro),
      numero: vazioParaNulo(v.numero),
      complemento: vazioParaNulo(v.complemento),
      bairro: vazioParaNulo(v.bairro),
      administradora: vazioParaNulo(v.administradora),
      numUnidades: inteiroOuNulo(v.numUnidades),
      sindicoNome: vazioParaNulo(v.sindicoNome),
      sindicoProfissional:
        v.sindicoProfissional === "true" ? true : v.sindicoProfissional === "false" ? false : null,
      finalidadeDetalhes: vazioParaNulo(v.finalidadeDetalhes),
      prazoDesejadoMeses: inteiroOuNulo(v.prazoDesejadoMeses) || null,
      arrecadacaoMensalCentavos: v.arrecadacaoMensal ?? null,
      inadimplenciaBps: inad != null && Number.isFinite(inad) ? Math.round(inad * 100) : null,
      assembleiaStatus: vazioParaNulo(v.assembleiaStatus),
    },
  };
}

// ---------------------------------------------------------------------------
// Erros de validação com o nome do campo como aparece na tela
// ---------------------------------------------------------------------------

/** Nome do campo na tela, por caminho do erro (camelCase da API). */
export const ROTULO_CAMPO_LEAD: Record<string, string> = {
  nome: "Nome",
  cpf: "CPF ou CNPJ",
  estadoCivil: "Estado civil",
  ocupacao: "Ocupação",
  rendaMensalCentavos: "Renda mensal",
  whatsapp: "WhatsApp",
  email: "E-mail",
  cidade: "Cidade",
  estado: "UF",
  produto: "Produto",
  objetivoCredito: "Objetivo do crédito",
  tipoImovel: "Tipo de imóvel",
  tipoImovelDetalhes: "Esclarecimento sobre o imóvel",
  situacaoImovel: "Situação do imóvel",
  tipoPessoa: "Tipo de pessoa",
  valorImovelCentavos: "Valor do imóvel",
  saldoDevedorCentavos: "Saldo devedor",
  valorCreditoCentavos: "Valor buscado",
  consultorId: "Quem atende",
  parceiroId: "Parceiro que indicou",
  origem: "Origem",
  "condominio.cnpj": "CNPJ",
  "condominio.sindicoNome": "Nome do síndico",
  "condominio.sindicoCpf": "CPF do síndico",
  "condominio.administradora": "Administradora",
  "condominio.numUnidades": "Número de unidades",
  "condominio.arrecadacaoMensalCentavos": "Arrecadação mensal",
  "condominio.inadimplenciaBps": "Inadimplência",
  "condominio.prazoDesejadoMeses": "Prazo desejado",
  "condominio.finalidadeDetalhes": "Detalhes da finalidade",
  "condominio.assembleiaStatus": "Assembleia",
};

export function rotuloDoCampo(caminho: (string | number)[]): string {
  const chave = caminho.join(".");
  return ROTULO_CAMPO_LEAD[chave] ?? ROTULO_CAMPO_LEAD[String(caminho[caminho.length - 1])] ?? "Dado informado";
}

type Problema = {
  code?: string;
  path: (string | number)[];
  message?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  format?: string;
  origin?: string;
};

/** Mensagens que o próprio zod gera (em inglês); as nossas, escritas à mão, não. */
const ehMensagemPadraoDoZod = (m: string) =>
  /^(Invalid|Too small|Too big|Expected|Required|Unrecognized|Input )/i.test(m.trim());

/** O que deu errado, em português (o zod devolve mensagens em inglês). */
export function mensagemDoProblema(p: Problema): string {
  // Mensagem escrita por nós ("CNPJ inválido", "Use formato AAAA-MM-DD") vale como está.
  if (p.message && !ehMensagemPadraoDoZod(p.message)) return p.message;
  switch (p.code) {
    case "too_small":
      return p.origin === "string" || p.origin === undefined
        ? `precisa ter pelo menos ${String(p.minimum)} caracteres`
        : "valor abaixo do permitido";
    case "too_big":
      return p.origin === "string" ? "texto longo demais" : "valor acima do permitido";
    case "invalid_format":
      return p.format === "email" ? "e-mail inválido" : "formato inválido";
    default:
      return "valor inválido";
  }
}

/**
 * "Valor buscado: valor inválido · WhatsApp: precisa ter pelo menos 8
 * caracteres". Até 3 problemas, como a API já resumia.
 */
export function resumirProblemas(problemas: Problema[], limite = 3): string {
  return problemas
    .slice(0, limite)
    .map((p) => `${rotuloDoCampo(p.path)}: ${mensagemDoProblema(p)}`)
    .join(" · ");
}
