import { formatCpfOrCnpj, limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { formatPhoneBr } from "@/lib/formatters/phone";
import {
  comissaoDaOperacao,
  regraDoParceiro,
  type RegrasPorProduto,
} from "@/lib/parceiros/comissao-regras";

import {
  COMISSAO_CGI_PADRAO_BPS,
  COMISSAO_CONDOMINIO_BPS,
  CREDIOS,
  MODULOS_V7,
  normalizarProdutos,
  PRAZO_CGI_DIAS_UTEIS,
  PRAZO_CONDOMINIO_DIAS_CORRIDOS,
} from "./modelo";

// Preenche os campos {{...}} do modelo com os dados do parceiro. Puro (sem
// banco) pra ser testável.

export type DadosParceiroContrato = {
  nome: string;
  empresa: string | null;
  cpfCnpj: string;
  email: string;
  whatsapp: string | null;
  /** CGI: percentual combinado. null = tabela vigente (comissao-regras.ts). */
  comissaoPadraoBps: number | null;
  /** Condomínio: percentual combinado (0062). Ausente/null = tabela vigente. */
  comissaoCondominioBps?: number | null;
  /** Produtos que o contrato cobre (v6). Ausente = contratos até a v5. */
  produtos?: string[];
  /** PJ: quem assina pela empresa. Ausente = a pessoa do cadastro (`nome`). */
  representanteNome?: string | null;
  representanteCpf?: string | null;
};

/**
 * Regra de comissão de cada produto que entra no contrato: o percentual
 * combinado no cadastro ou a tabela vigente. O texto, o que é gravado no
 * contrato e a impressão digital dos dados saem todos daqui.
 */
export function regrasDoContrato(
  p: Pick<DadosParceiroContrato, "comissaoPadraoBps" | "comissaoCondominioBps" | "produtos">,
): RegrasPorProduto {
  const doCadastro = { CGI: p.comissaoPadraoBps, CONDOMINIO: p.comissaoCondominioBps };
  const out: RegrasPorProduto = {};
  for (const x of normalizarProdutos(p.produtos ?? [])) out[x] = regraDoParceiro(x, doCadastro[x]);
  return out;
}

const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;

/** Data por extenso no fuso de Brasília: "13 de outubro de 2026". */
export function dataExtenso(d: Date): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).formatToParts(d);
  const get = (t: string) => Number(partes.find((p) => p.type === t)?.value ?? 0);
  return `${get("day")} de ${MESES[get("month") - 1]} de ${get("year")}`;
}

/** 300 → "3,00" */
export function percentual(bps: number): string {
  return (bps / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const DIGITO: Record<string, string> = {
  "0": "zero", "1": "um", "2": "dois", "3": "três", "4": "quatro",
  "5": "cinco", "6": "seis", "7": "sete", "8": "oito", "9": "nove",
  ",": "vírgula",
};

/** "3,00" → "três vírgula zero zero por cento" (mesma forma dos contratos v1/v2). */
export function percentualExtenso(pct: string): string {
  const palavras = pct.split("").map((c) => DIGITO[c]).filter(Boolean);
  return `${palavras.join(" ")} por cento`;
}

function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** 100000000 → "R$ 1.000.000,00" */
function reais(centavos: number): string {
  const v = (centavos / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `R$ ${v}`;
}

function camposDoPercentual(prefixo: string, bps: number): Record<string, string> {
  const pct = percentual(bps);
  return { [`${prefixo}.pct`]: pct, [`${prefixo}.extenso`]: percentualExtenso(pct) };
}

/**
 * v7 em diante: escolhe a redação de CGI pelo tipo da regra e devolve os
 * números dela. O exemplo do degrau é CALCULADO pela mesma função que paga a
 * comissão, então o texto nunca promete um valor diferente do que sai.
 */
function comissaoV7(
  modelo: string,
  p: DadosParceiroContrato,
): { modelo: string; campos: Record<string, string> } {
  const cgi = regraDoParceiro("CGI", p.comissaoPadraoBps);
  const condominio = regraDoParceiro("CONDOMINIO", p.comissaoCondominioBps);
  if (condominio.tipo !== "fixa" || (cgi.tipo === "faixas" && cgi.faixas.length !== 2)) {
    // A v7 só sabe descrever duas faixas em CGI e percentual único em
    // condomínio. Tabela de outro formato pede texto novo, não improviso.
    throw new Error("A tabela de comissão não cabe no texto da v7: crie uma versão nova do contrato.");
  }

  const redacao: Record<string, string> = MODULOS_V7.regraCgi[cgi.tipo];
  const campos = camposDoPercentual("condominio", condominio.bps);
  if (cgi.tipo === "fixa") {
    Object.assign(campos, camposDoPercentual("cgi", cgi.bps));
  } else {
    const [ate, acima] = cgi.faixas as [(typeof cgi.faixas)[0], (typeof cgi.faixas)[0]];
    const limite = ate.ateCentavos!;
    Object.assign(
      campos,
      camposDoPercentual("cgi.ate", ate.bps),
      camposDoPercentual("cgi.acima", acima.bps),
      {
        "cgi.limite": reais(limite),
        "cgi.ate.exemplo": reais(comissaoDaOperacao(cgi, limite).valorCentavos),
        "cgi.acima.base": reais(limite + 1),
        "cgi.acima.exemplo": reais(comissaoDaOperacao(cgi, limite + 1).valorCentavos),
      },
    );
  }
  return {
    modelo: modelo.replace(/\{\{regra\.(\w+)\}\}/g, (m, k: string) => redacao[k] ?? m),
    campos,
  };
}

export function mesclarContrato(
  modelo: string,
  p: DadosParceiroContrato,
  data: Date,
): string {
  // limparDocumento mantém as LETRAS do CNPJ alfanumérico (Receita, jul/2026).
  // Tirar "tudo que não é dígito" encolhia o CNPJ e o contrato saía em nome da
  // pessoa física, com número de documento inexistente.
  const doc = limparDocumento(p.cpfCnpj);
  const pj = doc.length === 14;
  // PJ: quem contrata é a empresa; a pessoa cadastrada assina como representante.
  const nome = pj && p.empresa ? p.empresa : p.nome;
  const repNome = p.representanteNome?.trim() || p.nome;
  const repCpf = (p.representanteCpf ?? "").replace(/\D/g, "");
  const representante =
    pj && p.empresa
      ? `, neste ato representada por ${escapar(repNome)}${
          repCpf.length === 11 ? `, CPF ${formatCpfOrCnpj(repCpf)}` : ""
        }`
      : "";
  // Campos {{comissao.cgi}} e {{comissao.condominio}}: só os textos até a v6.
  const cgi = percentual(p.comissaoPadraoBps ?? COMISSAO_CGI_PADRAO_BPS);
  const cond = percentual(p.comissaoCondominioBps ?? COMISSAO_CONDOMINIO_BPS);
  const v7 = comissaoV7(modelo, p);

  const campos: Record<string, string> = {
    "credios.razaoSocial": CREDIOS.razaoSocial,
    "credios.cnpj": CREDIOS.cnpj,
    "credios.endereco": CREDIOS.endereco,
    "parceiro.nome": escapar(nome),
    "parceiro.documento": formatCpfOrCnpj(doc),
    "parceiro.representante": representante,
    "parceiro.email": escapar(p.email),
    "parceiro.telefone": p.whatsapp ? escapar(formatPhoneBr(p.whatsapp)) : "não informado",
    "comissao.cgi": cgi,
    "comissao.cgiExtenso": percentualExtenso(cgi),
    "comissao.cgiPrazo": String(PRAZO_CGI_DIAS_UTEIS),
    "comissao.condominio": cond,
    "comissao.condominioExtenso": percentualExtenso(cond),
    "comissao.condominioPrazo": String(PRAZO_CONDOMINIO_DIAS_CORRIDOS),
    "contrato.data": dataExtenso(data),
    ...v7.campos,
  };
  return v7.modelo.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k: string) => campos[k] ?? m);
}

/** Nome que assina/aparece como parte (empresa, se PJ). */
export function nomeContratual(p: Pick<DadosParceiroContrato, "nome" | "empresa" | "cpfCnpj">): string {
  return limparDocumento(p.cpfCnpj).length === 14 && p.empresa ? p.empresa : p.nome;
}
