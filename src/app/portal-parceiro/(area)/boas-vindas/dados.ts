import "server-only";

import { eq, sql } from "drizzle-orm";
import { cache } from "react";

import { leads, parceiros, parceiroSimulacoes } from "../../../../../db/schema";
import { db } from "@/lib/db";
import { limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { regraDoParceiro } from "@/lib/parceiros/comissao-regras";
import { normalizarProdutos } from "@/lib/portal-parceiro/contrato/modelo";
import { comissaoContratada, situacaoContratual } from "@/lib/portal-parceiro/contrato/servico";
import type { ParceiroSessao } from "@/lib/portal-parceiro/sessao";

import type { Remuneracao, SituacaoDoParceiro } from "./conteudo";

/** Já viu as boas-vindas? Grava-se pelo navegador (api/portal-parceiro/boas-vindas). */
export async function jaViuBoasVindas(parceiroId: string): Promise<boolean> {
  const [p] = await db
    .select({ em: parceiros.boasVindasEm })
    .from(parceiros)
    .where(eq(parceiros.id, parceiroId))
    .limit(1);
  return !!p?.em;
}

export async function situacaoDoParceiro(
  sessao: Pick<ParceiroSessao, "parceiroId" | "produtosHabilitados">,
): Promise<SituacaoDoParceiro> {
  const id = sessao.parceiroId;
  const [contrato, [p]] = await Promise.all([
    situacaoContratual(id, sessao.produtosHabilitados),
    db
      .select({
        pixChave: parceiros.pixChave,
        cpfCnpj: parceiros.cpfCnpj,
        jaSimulou: sql<boolean>`exists (select 1 from ${parceiroSimulacoes} where ${parceiroSimulacoes.parceiroId} = ${id})`,
        jaIndicou: sql<boolean>`exists (select 1 from ${leads} where ${leads.parceiroId} = ${id})`,
      })
      .from(parceiros)
      .where(eq(parceiros.id, id))
      .limit(1),
  ]);
  return {
    contratoAssinado: contrato.liberados.length > 0,
    aguardandoCredios: contrato.vigente?.status === "assinado_parceiro",
    temPix: !!p?.pixChave?.trim(),
    pj: limparDocumento(p?.cpfCnpj).length === 14,
    jaSimulou: !!p?.jaSimulou,
    jaIndicou: !!p?.jaIndicou,
  };
}

/**
 * Quanto este parceiro recebe em cada produto habilitado: a regra do contrato
 * em vigor; sem contrato que cubra o produto, o que ele vai assinar (percentual
 * do cadastro ou a tabela vigente).
 */
export const remuneracaoDoParceiro = cache(
  async (parceiroId: string, produtosHabilitados: readonly string[]): Promise<Remuneracao[]> => {
    const [cad] = await db
      .select({ CGI: parceiros.comissaoPadraoBps, CONDOMINIO: parceiros.comissaoCondominioBps })
      .from(parceiros)
      .where(eq(parceiros.id, parceiroId))
      .limit(1);
    const agora = new Date();
    return Promise.all(
      normalizarProdutos(produtosHabilitados).map(async (produto): Promise<Remuneracao> => {
        const c = await comissaoContratada(parceiroId, produto, agora);
        if (c.situacao === "contrato") return { produto, regra: c.regra, contratada: true };
        if (c.situacao === "ilegivel") return { produto, regra: null, contratada: true };
        return { produto, regra: regraDoParceiro(produto, cad?.[produto]), contratada: false };
      }),
    );
  },
);
