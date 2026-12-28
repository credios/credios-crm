// Boas-vindas do parceiro: próximos passos e remuneração. Puro, para os testes;
// quem lê o banco é dados.ts. Percentual e exemplo saem sempre de
// comissao-regras.ts, a mesma conta do contrato e do lançamento da comissão.

import {
  comissaoDaOperacao,
  pctDaComissao,
  type RegraComissao,
} from "@/lib/parceiros/comissao-regras";
import type { ProdutoContrato } from "@/lib/portal-parceiro/contrato/modelo";

// ───────────────────────── próximos passos ─────────────────────────

export type SituacaoDoParceiro = {
  /** Pelo menos um produto coberto por contrato assinado. */
  contratoAssinado: boolean;
  /** O parceiro assinou e falta a assinatura da Credios. */
  aguardandoCredios: boolean;
  temPix: boolean;
  /** Pessoa jurídica: recebe mediante nota fiscal. */
  pj: boolean;
  jaSimulou: boolean;
  jaIndicou: boolean;
};

export type Passo = {
  id: "contrato" | "pix" | "simular" | "cliente";
  titulo: string;
  descricao: string;
  href: string;
  acao: string;
  feito: boolean;
  /** Ainda não dá para fazer (a descrição diz por quê). */
  bloqueado: boolean;
};

export function passosDoParceiro(s: SituacaoDoParceiro): Passo[] {
  return [
    {
      id: "contrato",
      titulo: "Assinar o contrato",
      descricao: !s.contratoAssinado
        ? "Leia com calma e assine com um código enviado ao seu e-mail."
        : s.aguardandoCredios
          ? "Você já assinou. A Credios assina em seguida e a via final chega por e-mail."
          : "Assinado. A via final fica guardada aqui no portal.",
      href: "/portal-parceiro/contrato",
      acao: s.contratoAssinado ? "Ver o contrato" : "Ler e assinar",
      feito: s.contratoAssinado,
      bloqueado: false,
    },
    {
      id: "pix",
      titulo: "Cadastrar a chave PIX",
      descricao: s.temPix
        ? "Cadastrada. É para ela que transferimos as suas comissões."
        : "É para ela que transferimos as suas comissões.",
      href: "/portal-parceiro/perfil#pagamento",
      acao: s.temPix ? "Ver no perfil" : "Cadastrar chave PIX",
      feito: s.temPix,
      bloqueado: false,
    },
    {
      id: "simular",
      titulo: "Fazer uma simulação",
      descricao: "Informe o valor, veja as parcelas e baixe o PDF para mostrar ao cliente.",
      href: "/portal-parceiro/simulacoes",
      acao: s.jaSimulou ? "Simular de novo" : "Simular",
      feito: s.jaSimulou,
      bloqueado: false,
    },
    {
      id: "cliente",
      titulo: "Cadastrar o primeiro cliente",
      descricao: s.jaIndicou
        ? "Feito. Acompanhe cada etapa em Meus clientes."
        : s.contratoAssinado
          ? "Informe os dados e o valor. Nossa equipe fala com ele em até 1 dia útil."
          : "Fica liberado assim que você assinar o contrato.",
      href: s.jaIndicou ? "/portal-parceiro/clientes" : "/portal-parceiro/clientes/novo",
      acao: s.jaIndicou ? "Ver meus clientes" : "Cadastrar cliente",
      feito: s.jaIndicou,
      bloqueado: !s.jaIndicou && !s.contratoAssinado,
    },
  ];
}

/** O próximo a fazer: é o único que recebe o botão cheio. */
export const proximoPasso = (passos: readonly Passo[]): Passo | null =>
  passos.find((p) => !p.feito && !p.bloqueado) ?? null;

// ───────────────────────── remuneração ─────────────────────────

export type Remuneracao = {
  produto: ProdutoContrato;
  /** Null = o percentual gravado não se lê: a tela avisa e não mostra número. */
  regra: RegraComissao | null;
  /** false = condição que passa a valer quando ele assinar. */
  contratada: boolean;
};

// Valores das conversas de referência (plano da Heloísa, seção 5).
const EXEMPLO_FIXO_CENTAVOS: Record<ProdutoContrato, number> = {
  CGI: 80_000_000,
  CONDOMINIO: 30_000_000,
};

export type ExemploComissao = { baseCentavos: number; pct: string; valorCentavos: number };

/** Um exemplo; na tabela por faixa, um de cada lado do limite. */
export function exemplosDaRegra(produto: ProdutoContrato, regra: RegraComissao): ExemploComissao[] {
  let anterior = 0;
  const bases =
    regra.tipo === "fixa"
      ? [EXEMPLO_FIXO_CENTAVOS[produto]]
      : regra.faixas.map((f) => {
          const base = f.ateCentavos === null ? Math.round(anterior * 1.2) : Math.round(f.ateCentavos * 0.8);
          anterior = f.ateCentavos ?? anterior;
          return base;
        });
  return bases.map((baseCentavos) => {
    const c = comissaoDaOperacao(regra, baseCentavos);
    return { baseCentavos, pct: pctDaComissao(c.bps), valorCentavos: c.valorCentavos };
  });
}
