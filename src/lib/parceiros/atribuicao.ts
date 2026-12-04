import "server-only";

import { eq } from "drizzle-orm";

import { parceiros, parceirosConfig, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { aplicarRoteamento } from "@/lib/routing/engine";
import type { RoutingContext, RoutingDeps, RoutingResult } from "@/lib/routing/types";

import { decidirResponsavel, REGRA_CARTEIRA } from "./carteira-regras";

// Lead de parceiro vai para o responsável pelo parceiro (a carteira) ANTES do
// roteamento — não gasta a vez do rodízio. Sem responsável válido, segue as
// regras de sempre.

export type ConfigParceiros = { condominioParaResponsavel: boolean; distribuirTriagem: boolean };

const CONFIG_PADRAO: ConfigParceiros = { condominioParaResponsavel: true, distribuirTriagem: false };

export async function lerConfigParceiros(): Promise<ConfigParceiros> {
  const [c] = await db
    .select({
      condominioParaResponsavel: parceirosConfig.condominioParaResponsavel,
      distribuirTriagem: parceirosConfig.distribuirTriagem,
    })
    .from(parceirosConfig)
    .where(eq(parceirosConfig.id, 1))
    .limit(1);
  return c ?? CONFIG_PADRAO;
}

/** Id do responsável que deve receber um lead deste parceiro, ou null. */
export async function responsavelParaLead(
  parceiroId: string,
  produto: string | null | undefined,
): Promise<string | null> {
  const [row] = await db
    .select({
      id: users.id,
      perfil: users.perfil,
      ativo: users.ativo,
      moduloParceiros: users.moduloParceiros,
    })
    .from(parceiros)
    .innerJoin(users, eq(users.id, parceiros.consultorId))
    .where(eq(parceiros.id, parceiroId))
    .limit(1);
  if (!row) return null;
  const config = await lerConfigParceiros();
  return decidirResponsavel({ responsavel: row, produto, config });
}

/**
 * Roteamento de um lead que pode ter parceiro: carteira primeiro, regras
 * depois. Mesmo formato de `aplicarRoteamento` para os chamadores.
 */
export async function rotearComCarteira(
  parceiroId: string | null | undefined,
  ctx: RoutingContext,
  deps: RoutingDeps,
): Promise<RoutingResult> {
  if (parceiroId) {
    const id = await responsavelParaLead(parceiroId, ctx.produto).catch((e) => {
      console.error("[carteira] responsável do parceiro falhou:", e);
      return null;
    });
    if (id) return { consultorId: id, regraAplicada: REGRA_CARTEIRA, regraId: null };
  }
  return aplicarRoteamento(ctx, deps);
}
