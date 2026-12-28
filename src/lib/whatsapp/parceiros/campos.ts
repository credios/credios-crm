// Dados do cadastro na conversa: confere, normaliza, mascara e diz o que falta.
// Quem valida é a mesma função da página do portal (`conferirCadastro`), para
// os dois caminhos aceitarem o mesmo. Puro.

import { createHash } from "node:crypto";

import { UFS } from "@/lib/constants";
import {
  detectKind,
  isValidCnpj,
  isValidCpf,
  limparDocumento,
  maskCnpj,
} from "@/lib/formatters/cpf-cnpj";
import { formatProperName } from "@/lib/formatters/proper-name";
import { PARCEIRO_SEGMENTO_LABEL, type ParceiroSegmento } from "@/lib/parceiros/constants";
import {
  conferirCadastro,
  type DadosCadastro,
  type ErrosCadastro,
} from "@/lib/validators/cadastro-parceiro";

import { semAcento } from "./intencao";
import type { Leitura } from "./leitura";
import type { CampoColeta, Controle, DadosColetados, EmDuvida } from "./tipos";

// ── Extração por regra ──────────────────────────────────────────────────────

const RE_EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;

export function emailsNoTexto(texto: string): string[] {
  return [...new Set((texto.match(RE_EMAIL) ?? []).map((e) => e.toLowerCase().replace(/\.+$/, "")))];
}

/** Sequências com cara de CPF ou CNPJ (com ou sem pontuação), válidas ou não. */
export function documentosNoTexto(texto: string): string[] {
  // E-mail e endereço de site têm números que não são documento.
  const t = texto.replace(RE_EMAIL, " ").replace(/https?:\/\/\S+/gi, " ");
  const achados: string[] = [];
  const cnpj = /(?<![0-9A-Za-z])[0-9A-Za-z]{2}\.?[0-9A-Za-z]{3}\.?[0-9A-Za-z]{3}\/?[0-9A-Za-z]{4}-?\d{2}(?![0-9A-Za-z])/g;
  let resto = t;
  for (const m of t.match(cnpj) ?? []) {
    const d = limparDocumento(m);
    // Letra só em CNPJ de verdade: "administradora" tem 14 letras.
    if (/^\d{14}$/.test(d) || (/\d{4}/.test(d) && isValidCnpj(d))) {
      achados.push(d);
      resto = resto.replace(m, " ");
    }
  }
  for (const m of resto.match(/(?<!\d)\d{3}\.?\s?\d{3}\.?\s?\d{3}\s?-?\s?\d{2}(?!\d)/g) ?? []) {
    const d = limparDocumento(m);
    // Celular com DDD também tem 11 números: só conta como CPF se conferir ou
    // se vier escrito como CPF.
    if (isValidCpf(d) || /\d{3}\.\d{3}\.\d{3}/.test(m)) achados.push(d);
  }
  return [...new Set(achados)];
}

/** As palavras do valor estão no que a pessoa escreveu? A IA não pode inventar. */
export function estaNoTexto(valor: string, texto: string): boolean {
  const t = ` ${semAcento(texto).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const palavras = semAcento(valor).match(/[\p{L}\p{N}]+/gu) ?? [];
  return palavras.length > 0 && palavras.every((p) => t.includes(` ${p} `));
}

const UF_POR_NOME: Record<string, (typeof UFS)[number]> = {
  acre: "AC", alagoas: "AL", amazonas: "AM", amapa: "AP", bahia: "BA", ceara: "CE",
  "distrito federal": "DF", "espirito santo": "ES", goias: "GO", maranhao: "MA",
  "minas gerais": "MG", minas: "MG", "mato grosso do sul": "MS", "mato grosso": "MT",
  para: "PA", paraiba: "PB", pernambuco: "PE", piaui: "PI", parana: "PR",
  "rio de janeiro": "RJ", "rio grande do norte": "RN", rondonia: "RO", roraima: "RR",
  "rio grande do sul": "RS", "santa catarina": "SC", sergipe: "SE", "sao paulo": "SP",
  tocantins: "TO",
};

export function lerUf(v: string): string | null {
  const t = v.trim();
  if ((UFS as readonly string[]).includes(t.toUpperCase())) return t.toUpperCase();
  return UF_POR_NOME[semAcento(t)] ?? null;
}

/** "Blumenau/SC", "Blumenau - Santa Catarina", "Blumenau SC": a resposta inteira. */
export function cidadeNoTexto(texto: string): { cidade: string; estado: string } | null {
  const t = texto.trim();
  const m = t.match(/^([\p{L}'’.\- ]{3,60}?)\s*[,/-]\s*([\p{L} ]{2,30})$/u) ?? t.match(/^([\p{L}'’.\- ]{3,60}?)\s+([A-Za-z]{2})$/u);
  const estado = m && lerUf(m[2]!);
  return estado ? { cidade: m[1]!.trim(), estado } : null;
}

/** A sigla ou o nome do estado está escrito? Deduzir pela cidade não vale. */
function ufNoTexto(uf: string, texto: string): boolean {
  const t = semAcento(texto);
  const nomes = Object.entries(UF_POR_NOME).flatMap(([nome, sigla]) => (sigla === uf ? [nome] : []));
  return [uf.toLowerCase(), ...nomes].some((n) => new RegExp(`(?<![a-z])${n}(?![a-z])`).test(t));
}

// ── De quem é o dado ────────────────────────────────────────────────────────

const DE_OUTRO =
  /\b(?:dele|dela|deles|delas)\b|\b(?:meu|minha|do|da|um|uma|esse|essa|este|esta|o|a|outr[oa]) (?:\w+ )?cliente\b|\bd[oa] (?:meu|minha) (?!empresa|escritorio|firma|imobiliaria)\w+/;
const DE_ALGUEM = /\b(?:cpf|cnpj|documento|e-?mail|nome) d[oa] (?!meu |minha )(\w+)/;
const DO_CADASTRO =
  /^(?:empresa|escritorio|firma|imobiliaria|administradora|corretora|representante|responsavel|titular|socio|socia|trabalho|cadastro|contrato|parceiro|parceira)$/;
const PROPRIO = /\b(?:meu|minha|nosso|nossa) (?:novo |nova |melhor |proprio |numero d[eo] )?(?:cpf|cnpj|documento|e-?mail|nome|empresa|razao)\b|\b(?:me chamo|sou o|sou a|quem assina|assino)\b/;

/**
 * "O CPF dele é", "e-mail do meu cliente", "CPF do João": dado de outra pessoa
 * nunca entra no cadastro. Olha a frase em que o dado está; se ela não diz, vale
 * o resto da mensagem, a não ser que o dado seja a resposta ao que perguntamos.
 */
function deOutraPessoa(
  valor: string,
  texto: string,
  d: DadosColetados,
  respondeu: boolean,
  /** Perguntamos quem assina: "o CPF dele" é o dado pedido, e só "cliente" exclui. */
  quemAssina: boolean,
): boolean {
  const so = (v: string) => semAcento(v).replace(/[^a-z0-9@]/g, "");
  const frases = texto.split(/[\n;!?]+|\.(?=\s)/).map(semAcento);
  const frase = frases.find((f) => so(f).includes(so(valor))) ?? "";
  if (quemAssina) return /\bclientes?\b/.test(frase);
  if (PROPRIO.test(frase)) return false;
  const nomes = ` ${semAcento(`${d.nome ?? ""} ${d.representanteNome ?? ""}`)} `;
  const alguem = frase.match(DE_ALGUEM)?.[1];
  if (DE_OUTRO.test(frase) || (alguem && !DO_CADASTRO.test(alguem) && !nomes.includes(` ${alguem} `))) return true;
  return !respondeu && frases.some((f) => DE_OUTRO.test(f));
}

const CORRECAO =
  /\b(?:corrig\w+|corre[cs]\w+|errei|errad\w+|erro|na verdade|troc\w+|mud\w+|alter\w+|atualiz\w+|cert[oa]|mas|so que|porem|alias|ops|digo|desculp\w+|outr[oa]|nov[oa]|em vez|ao inves|no lugar|prefiro|usar|melhor|nao (?:e|eh|era))\b/;

/** Não quer mais o outro produto. "Também", "além" e "os dois" pesam mais que um "só" solto. */
function trocaDeProduto(t: string): boolean {
  if (/\b(?:nao quero|em vez|ao inves|no lugar|tir[ae]r?|retir[ae]r?|desist\w+|troc\w+)\b/.test(t)) return true;
  return /\b(?:so|somente|apenas|sem|na verdade)\b/.test(t) && !/\b(?:tambem|alem|junto|os dois|as duas|ambos|inclu\w+|acrescent\w+)\b/.test(t);
}

// ── Máscaras ────────────────────────────────────────────────────────────────

/** CPF "***.456.789-**"; CNPJ "12.345.***\/****-90". */
export function mascararDocumento(documento: string | null | undefined): string {
  const d = limparDocumento(documento);
  if (d.length === 14) {
    const m = maskCnpj(d);
    return `${m.slice(0, 7)}***/****-${m.slice(-2)}`;
  }
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  return "";
}

/** "marina@gmail.com" vira "ma***@gmail.com". */
export function mascararEmail(email: string | null | undefined): string | null {
  const [usuario, dominio] = (email ?? "").trim().toLowerCase().split("@");
  if (!usuario || !dominio) return null;
  return `${usuario.slice(0, usuario.length > 3 ? 2 : 1)}***@${dominio}`;
}

/** Só números, com ponto, barra, traço ou espaço no meio, mesmo colados em "cpf". */
const RE_NUMEROS = [
  /(?<!\d)\d{2}[.\s]?\d{3}[.\s]?\d{3}[\s/.]{0,3}\d{4}[\s-]{0,3}\d{2}(?!\d)/g,
  /(?<!\d)\d{3}[.\s]?\d{3}[.\s]?\d{3}[\s.-]{0,3}\d{2}(?!\d)/g,
];

/** Tira CPF e CNPJ de um trecho que vai por e-mail para a equipe. */
export function esconderDocumentos(texto: string): string {
  const semNumeros = RE_NUMEROS.reduce((t, re) => t.replace(re, (m) => mascararDocumento(m)), texto);
  // CNPJ com letras.
  return semNumeros.replace(/(?<![0-9A-Za-z])[0-9A-Za-z.\/-]{11,18}(?![0-9A-Za-z])/g, (m) => {
    const d = limparDocumento(m);
    return detectKind(d) !== "unknown" && /\d{5}/.test(d) ? mascararDocumento(d) : m;
  });
}

// ── O que falta ─────────────────────────────────────────────────────────────

export const ehPj = (d: DadosColetados) => limparDocumento(d.documento).length === 14;

/** Próxima pergunta do cadastro; null = dá para conferir. */
export function proximoCampo(d: DadosColetados, c: Controle): CampoColeta | null {
  const pulou = (campo: CampoColeta) => !!c.pulou?.includes(campo);
  if (!d.documento) return "documento";
  if (ehPj(d)) {
    if (!d.empresa) return "empresa";
    if (!d.representanteNome || !d.representanteCpf) return "representante";
    if (!d.atividadeIntermediacao && !pulou("atividade")) return "atividade";
  } else if (!d.nome) return "nome";
  if (!d.email) return "email";
  if ((!d.cidade || !d.estado) && !pulou("cidade")) return "cidade";
  if (!d.segmento && !pulou("segmento")) return "segmento";
  return null;
}

/** Quem não quer informar segue sem isto. Os outros campos o contrato exige. */
export const CAMPOS_OPCIONAIS: readonly CampoColeta[] = ["atividade", "cidade", "segmento"];

export function montarCadastro(
  d: DadosColetados,
  telefone: string,
): { dados: DadosCadastro; erros: null } | { dados: null; erros: ErrosCadastro } {
  return conferirCadastro({
    ...d,
    produtos: d.produtos ?? null,
    whatsapp: telefone,
  });
}

/** Muda quando qualquer dado muda: o "sim" só vale para o resumo que foi lido. */
export function impressaoDosDados(d: DadosColetados): string {
  const linhas = [
    [...(d.produtos ?? [])].sort().join(),
    d.documento, d.empresa, d.representanteNome, d.representanteCpf, d.atividadeIntermediacao,
    d.nome, d.email, d.cidade, d.estado, d.segmento,
  ].map((v) => v ?? "");
  return createHash("sha256").update(linhas.join("|")).digest("hex").slice(0, 16);
}

// ── Aplicar o que foi lido ──────────────────────────────────────────────────

export type ErroCampo = {
  campo: CampoColeta;
  tipo: "cnpj" | "cpf" | "cpf_representante" | "email" | "nome" | "nome_representante";
};

export type Aplicacao = {
  dados: DadosColetados;
  /** Preenchidos agora, que estavam vazios. */
  novos: CampoColeta[];
  /** Já tinham valor e mudaram. */
  trocados: (CampoColeta | "produto")[];
  erros: ErroCampo[];
  /** Escrito pela pessoa, mas não dá para gravar sem perguntar. */
  emDuvida: EmDuvida | null;
};

const CPF_VALIDO = "52998224725";

/** Erro que a página mostraria para este campo, com os outros em ordem. */
function erroEm(campo: "nome" | "representanteNome" | "email", valor: string): boolean {
  return !!conferirCadastro({
    documento: campo === "representanteNome" ? "11222333000181" : CPF_VALIDO,
    [campo]: valor,
  }).erros?.[campo];
}

/** Tudo maiúsculo ou tudo minúsculo vira "Maria da Silva"; o resto fica como veio. */
function arrumarNome(v: string): string {
  const t = v.replace(/\s+/g, " ").trim();
  return t === t.toUpperCase() || t === t.toLowerCase() ? formatProperName(t) : t;
}

/**
 * Junta o que a leitura achou aos dados da conversa. Só entra o que passa na
 * validação, está escrito na mensagem (`textoDaPessoa`) e é da própria pessoa.
 * Documento, nome e e-mail já informados só mudam quando ela diz que é para
 * mudar ou responde ao que perguntamos.
 */
export function aplicarLeitura(
  atual: DadosColetados,
  l: Leitura,
  textoDaPessoa: string,
  /** O que tinha sido perguntado: desempata um CPF solto. */
  perguntado: CampoColeta | null,
  /** Acabamos de pedir um dado de novo ou de perguntar o que mudar. */
  corrigindo = false,
): Aplicacao {
  const dados: DadosColetados = { ...atual };
  const novos: CampoColeta[] = [];
  const trocados: Aplicacao["trocados"] = [];
  const erros: ErroCampo[] = [];
  const marcar = (campo: CampoColeta, antes: unknown, depois: unknown) => {
    if (antes === depois) return;
    const lista: (CampoColeta | "produto")[] = antes ? trocados : novos;
    if (!lista.includes(campo)) lista.push(campo);
  };

  // "marina.nova@" não é um pedido de mudança.
  const t = semAcento(textoDaPessoa.replace(RE_EMAIL, " "));
  const correcao = corrigindo || l.confirmacao === "nao" || CORRECAO.test(t) || PROPRIO.test(t);
  let emDuvida: EmDuvida | null = null;
  const alheio = (valor: string, campo: CampoColeta) =>
    deOutraPessoa(valor, textoDaPessoa, atual, corrigindo || perguntado === campo, perguntado === "representante");
  const podeTrocar = (campo: CampoColeta, antes: string | null | undefined, valor: string) => {
    if (!antes || antes === valor || correcao || perguntado === campo) return true;
    emDuvida ??= { campo, valor, troca: true };
    return false;
  };

  if (l.produtos.length > 0) {
    // "Também quero condomínio" soma; só troca quem diz que não quer mais o outro.
    const quer = trocaDeProduto(t) ? l.produtos : [...l.produtos, ...(atual.produtos ?? [])];
    const produtos = (["CGI", "CONDOMINIO"] as const).filter((p) => quer.includes(p));
    if (atual.produtos?.length && atual.produtos.join() !== produtos.join()) trocados.push("produto");
    dados.produtos = produtos;
  }

  // Documento: os números têm de estar na mensagem, na ordem em que vieram.
  const corrido = limparDocumento(textoDaPessoa);
  const veio = (v: string | undefined) => {
    const d = limparDocumento(v);
    return d.length >= 8 && corrido.includes(d) ? d : null;
  };
  let documento = veio(l.campos.documento);
  let cpfRep = veio(l.campos.representanteCpf);
  // Na resposta sobre quem assina, "o CPF dele" é o de quem assina.
  if (documento && alheio(documento, "documento")) documento = null;
  if (cpfRep && alheio(cpfRep, "representante")) cpfRep = null;
  const jaPj = ehPj(dados);
  // CPF solto: com CNPJ já informado e quem assina em aberto, é de quem assina.
  if (documento && documento.length === 11 && !cpfRep && jaPj && perguntado === "representante") {
    cpfRep = documento;
    documento = null;
  }
  // E o contrário: sem CNPJ nenhum, "CPF de quem assina" é o documento do cadastro.
  if (cpfRep && !documento && !jaPj) {
    documento = cpfRep;
    cpfRep = null;
  }

  if (documento && podeTrocar("documento", atual.documento, documento)) {
    const cnpj = documento.length > 11 || /[A-Z]/.test(documento);
    if (cnpj ? isValidCnpj(documento) : isValidCpf(documento)) {
      marcar("documento", atual.documento, documento);
      dados.documento = documento;
      if (!cnpj) {
        // Passou a ser pessoa física: o que era da empresa não vale mais.
        if (!dados.nome && dados.representanteNome) dados.nome = dados.representanteNome;
        dados.empresa = null;
        dados.representanteNome = null;
        dados.representanteCpf = null;
        dados.atividadeIntermediacao = null;
      }
    } else erros.push({ campo: "documento", tipo: cnpj ? "cnpj" : "cpf" });
  }

  const pj = ehPj(dados);
  if (cpfRep && podeTrocar("representante", dados.representanteCpf, cpfRep)) {
    if (isValidCpf(cpfRep)) {
      marcar("representante", atual.representanteCpf, cpfRep);
      dados.representanteCpf = cpfRep;
    } else erros.push({ campo: "representante", tipo: "cpf_representante" });
  }

  const deNome = (v: string | undefined) =>
    v && estaNoTexto(v, textoDaPessoa) && !alheio(v, "nome") ? arrumarNome(v) : null;
  const empresa = l.campos.empresa && estaNoTexto(l.campos.empresa, textoDaPessoa) ? l.campos.empresa.trim() : null;
  if (empresa && empresa.length >= 2 && empresa.length <= 160 && (pj || !dados.documento)) {
    marcar("empresa", atual.empresa, empresa);
    dados.empresa = empresa;
  }

  let nome = deNome(l.campos.nome);
  let nomeRep = deNome(l.campos.representanteNome);
  // Na empresa, a pergunta é "quem assina": o nome solto é a resposta dela.
  if (pj && nome && !nomeRep && perguntado === "representante") {
    nomeRep = nome;
    nome = null;
  }
  if (!pj && dados.documento && nomeRep && !nome) {
    nome = nomeRep;
    nomeRep = null;
  }
  if (nomeRep) {
    if (erroEm("representanteNome", nomeRep)) {
      if (!dados.representanteNome) erros.push({ campo: "representante", tipo: "nome_representante" });
    } else if (podeTrocar("representante", dados.representanteNome, nomeRep)) {
      marcar("representante", atual.representanteNome, nomeRep);
      dados.representanteNome = nomeRep;
    }
  }
  if (nome) {
    // Só o primeiro nome ("sou o João") não é erro: a pergunta do nome vem depois.
    if (!erroEm("nome", nome)) {
      if (podeTrocar("nome", atual.nome, nome)) {
        marcar("nome", atual.nome, nome);
        dados.nome = nome;
      }
    } else if (perguntado === "nome") erros.push({ campo: "nome", tipo: "nome" });
  }

  if (l.campos.email) {
    const email = l.campos.email.trim().toLowerCase();
    const escritos = emailsNoTexto(textoDaPessoa);
    if (escritos.includes(email)) {
      if (alheio(email, "email") || !podeTrocar("email", atual.email, email)) {
        // Fica o que já estava.
      } else if (erroEm("email", email)) erros.push({ campo: "email", tipo: "email" });
      else {
        marcar("email", atual.email, email);
        dados.email = email;
      }
    } else if (!atual.email || correcao || perguntado === "email") {
      // A IA "corrigiu" ou montou o e-mail: quem confirma é a pessoa.
      const [valor] = escritos;
      if (!valor) erros.push({ campo: "email", tipo: "email" });
      else if (!alheio(valor, "email")) emDuvida = { campo: "email", valor, troca: false };
    }
  }

  if (l.atividade && (pj || !dados.documento)) {
    marcar("atividade", atual.atividadeIntermediacao, l.atividade);
    dados.atividadeIntermediacao = l.atividade;
  }
  const ufLida = l.campos.estado ? lerUf(l.campos.estado) : null;
  const uf = ufLida && ufNoTexto(ufLida, textoDaPessoa) ? ufLida : null;
  const cidade =
    l.campos.cidade && estaNoTexto(l.campos.cidade, textoDaPessoa) ? arrumarNome(l.campos.cidade).slice(0, 120) : null;
  if (cidade) {
    // Cidade nova sem a UF: a UF antiga era da outra cidade.
    if (atual.cidade && atual.cidade !== cidade && !uf) dados.estado = null;
    marcar("cidade", atual.cidade, cidade);
    dados.cidade = cidade;
  }
  if (uf) {
    if (!cidade) marcar("cidade", atual.estado, uf);
    dados.estado = uf;
  }
  if (l.segmento) {
    marcar("segmento", atual.segmento, l.segmento);
    dados.segmento = l.segmento;
  }
  return { dados, novos, trocados, erros, emDuvida };
}

/** Linhas do resumo, com o documento mascarado. */
export function linhasDoResumo(d: DadosColetados, produtos: string): string[] {
  const pj = ehPj(d);
  const cidade = [d.cidade, d.estado].filter(Boolean).join("/");
  return [
    pj ? `Empresa: ${d.empresa}` : `Nome: ${d.nome}`,
    `${pj ? "CNPJ" : "CPF"}: ${mascararDocumento(d.documento)}`,
    ...(pj ? [`Quem assina: ${d.representanteNome}, CPF ${mascararDocumento(d.representanteCpf)}`] : []),
    `E-mail: ${d.email}`,
    `Produtos: ${produtos}`,
    ...(cidade ? [`Cidade: ${cidade}`] : []),
    ...(d.segmento ? [`Área de atuação: ${PARCEIRO_SEGMENTO_LABEL[d.segmento as ParceiroSegmento] ?? d.segmento}`] : []),
  ];
}

