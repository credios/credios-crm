// Cobertura temporária (férias, licença): uma regra ativa cuja ÚNICA condição é
// `valida_ate` e que atribui a um usuário vale também para quem escolhe o
// consultor fora do motor de roteamento (agenda pública, Heloísa). Desligar a
// regra, ou o prazo passar, devolve tudo ao normal.

import { and, eq } from "drizzle-orm";

import { users } from "../../../db/schema";
import { db } from "@/lib/db";

import { regraDeCobertura } from "./conditions";
import { realRoutingDeps } from "./db-deps";

export async function consultorDeCobertura(
  agora: Date = new Date(),
): Promise<{ id: string; email: string; nome: string } | null> {
  try {
    const regra = regraDeCobertura(await realRoutingDeps.listActiveRules(), agora);
    const usuarioId = (regra?.parametros as { usuario_id?: string } | null)?.usuario_id;
    if (!usuarioId) return null;
    const [u] = await db
      .select({ id: users.id, email: users.email, nome: users.nome })
      .from(users)
      .where(and(eq(users.id, usuarioId), eq(users.ativo, true)))
      .limit(1);
    return u ?? null;
  } catch (e) {
    console.error("[cobertura] falhou (segue a régua normal):", e);
    return null;
  }
}
