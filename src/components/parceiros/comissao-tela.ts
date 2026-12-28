// A comissão nas telas internas: a escolha em "Emitir contrato" (tabela da
// Credios ou percentual combinado) e a regra em vigor na ficha. Módulo puro
// (coberto em tests/parceiros-comissao-tela.test.ts).

import {
  descreverRegra,
  regraDoParceiro,
  TABELA_VIGENTE,
  type RegraComissao,
} from "@/lib/parceiros/comissao-regras";
import type { ComissaoContratada } from "@/lib/portal-parceiro/contrato/cobertura";
import type { ProdutoContrato } from "@/lib/portal-parceiro/contrato/modelo";

export type EscolhaComissao = {
  modo: "tabela" | "combinado";
  /** Percentual digitado ("2,5"). Só vale em `combinado`. */
  texto: string;
};

export type Escolhas = Record<ProdutoContrato, EscolhaComissao>;

/** 300 → "3" · 350 → "3,5" */
export function pctDeBps(bps: number | null): string {
  return bps == null ? "" : (bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

/** "3,5" → 350. Vazio ou fora de 0 a 100 = null, nunca zero. */
export function bpsDePct(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) : null;
}

/** Cadastro sem percentual abre em "Tabela da Credios"; com percentual, no combinado. */
export function escolhaInicial(bpsDoCadastro: number | null): EscolhaComissao {
  return bpsDoCadastro == null
    ? { modo: "tabela", texto: "" }
    : { modo: "combinado", texto: pctDeBps(bpsDoCadastro) };
}

/** null = tabela · número = combinado · undefined = percentual que não se lê. */
export function bpsDaEscolha(e: EscolhaComissao): number | null | undefined {
  return e.modo === "tabela" ? null : (bpsDePct(e.texto) ?? undefined);
}

/** O que a prévia recebe em `cgi`/`cond`. Ausente = o que está no cadastro. */
export function parametroDaPrevia(e: EscolhaComissao): string | undefined {
  const bps = bpsDaEscolha(e);
  return bps === null ? "tabela" : bps === undefined ? undefined : String(bps);
}

/**
 * Os percentuais do POST de emissão. Só dos produtos marcados: o outro fica
 * como está no cadastro. `invalido` = algum percentual combinado sem número.
 */
export function percentuaisDaEmissao(
  produtos: readonly string[],
  escolhas: Escolhas,
): { invalido: true } | {
  invalido: false;
  corpo: { comissaoCgiBps?: number | null; comissaoCondominioBps?: number | null };
} {
  const corpo: { comissaoCgiBps?: number | null; comissaoCondominioBps?: number | null } = {};
  for (const [produto, campo] of [
    ["CGI", "comissaoCgiBps"],
    ["CONDOMINIO", "comissaoCondominioBps"],
  ] as const) {
    if (!produtos.includes(produto)) continue;
    const bps = bpsDaEscolha(escolhas[produto]);
    if (bps === undefined) return { invalido: true };
    corpo[campo] = bps;
  }
  return { invalido: false, corpo };
}

export const descricaoDaTabela = (produto: ProdutoContrato) => descreverRegra(TABELA_VIGENTE[produto]);

/**
 * Aviso de mudança: o contrato assinado hoje paga uma coisa e o novo pagaria
 * outra. null = nada muda (ou ainda não há contrato, ou o percentual não se lê).
 */
export function mudancaDeComissao(
  produto: ProdutoContrato,
  contratoAtual: string | null,
  escolha: EscolhaComissao,
): { de: string; para: string } | null {
  const bps = bpsDaEscolha(escolha);
  if (!contratoAtual || bps === undefined) return null;
  const regra: RegraComissao = regraDoParceiro(produto, bps);
  const para = descreverRegra(regra);
  return para === contratoAtual ? null : { de: contratoAtual, para };
}

// ── Regra em vigor (Gestão comercial da ficha) ──────────────────────────────

export type ComissaoEmVigor = {
  /** "3%" · "1,5% até R$ 1 milhão e 2% acima disso". null = não se lê no contrato. */
  descricao: string | null;
  origem: "contrato" | "cadastro" | "tabela";
  /** O que o próximo contrato terá, quando for diferente do contrato em vigor. */
  proximo: string | null;
};

export const ORIGEM_COMISSAO_ROTULO: Record<ComissaoEmVigor["origem"], string> = {
  contrato: "Contrato assinado",
  cadastro: "Cadastro do parceiro",
  tabela: "Tabela da Credios",
};

/**
 * O que vale hoje para um produto: o contrato assinado manda; sem contrato que
 * cubra o produto, o percentual do cadastro ou a tabela. A mesma ordem de
 * `sugestaoDeComissao`.
 */
export function comissaoEmVigor(
  produto: ProdutoContrato,
  bpsDoCadastro: number | null,
  contratada: ComissaoContratada,
): ComissaoEmVigor {
  const doCadastro = descreverRegra(regraDoParceiro(produto, bpsDoCadastro));
  if (contratada.situacao === "sem_contrato") {
    return {
      descricao: doCadastro,
      origem: bpsDoCadastro == null ? "tabela" : "cadastro",
      proximo: null,
    };
  }
  const descricao = contratada.situacao === "contrato" ? descreverRegra(contratada.regra) : null;
  return { descricao, origem: "contrato", proximo: doCadastro === descricao ? null : doCadastro };
}
