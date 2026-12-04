import "server-only";

import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";

import { parceiroContratos, parceiroUsuarios, parceiros } from "../../../db/schema";
import { db } from "@/lib/db";

import { convidarParceiro } from "./conta";

/**
 * Parceiros que já têm contrato assinado mas ainda não têm login no portal
 * novo — na prática, os que vieram do portal antigo. São os que precisam de
 * convite na virada (as senhas antigas não migram).
 *
 * Inclui quem foi convidado e deixou o convite VENCER sem criar senha: antes
 * o lote só pegava "sem_acesso", e os 11 convites de 13/10 que expiraram em
 * 20/10 ficavam de fora de "Convidar todos".
 */
export async function parceirosParaConvidar() {
  return db
    .select({ id: parceiros.id, nome: parceiros.nome, email: parceiros.email })
    .from(parceiros)
    .where(
      and(
        or(
          eq(parceiros.portalAcesso, "sem_acesso"),
          and(
            eq(parceiros.portalAcesso, "convidado"),
            sql`exists (
              select 1 from ${parceiroUsuarios} u
              where u.parceiro_id = ${parceiros.id}
                and u.senha_hash is null
                and (u.convite_expira_em is null or u.convite_expira_em < now())
            )`,
          ),
        ),
        isNotNull(parceiros.email),
        sql`exists (
          select 1 from ${parceiroContratos} c
          where c.parceiro_id = ${parceiros.id}
            and ${inArray(sql`c.status`, ["assinado_parceiro", "concluido"])}
        )`,
      ),
    )
    .orderBy(parceiros.nome);
}

/** Convida todos, um a um. Falha de um não interrompe os demais. */
export async function convidarEmLote(autorId: string) {
  const alvos = await parceirosParaConvidar();
  const falhas: { nome: string; erro: string }[] = [];
  let enviados = 0;
  for (const p of alvos) {
    const r = await convidarParceiro(p.id, autorId);
    if (r.ok) enviados++;
    else falhas.push({ nome: p.nome, erro: r.erro });
  }
  return { total: alvos.length, enviados, falhas };
}
