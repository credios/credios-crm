import { and, eq, isNull } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { parceiroInteracoes, parceiros } from "../../../../../db/schema";
import { db } from "@/lib/db";
import { erro, limitar, origemInvalida } from "@/lib/portal-parceiro/http";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";

// POST /api/portal-parceiro/boas-vindas — o parceiro viu as boas-vindas. Grava
// só a primeira vez, e a ficha dele no CRM mostra quando foi.
export async function POST(request: NextRequest) {
  if (origemInvalida(request)) return erro("forbidden", 403);
  const sessao = await getParceiroSessao();
  if (!sessao) return erro("unauthorized", 401);
  const limite = limitar(request, "boas-vindas", 30, 15 * 60_000);
  if (limite) return limite;

  const agora = new Date();
  await db.transaction(async (tx) => {
    const gravou = await tx
      .update(parceiros)
      .set({ boasVindasEm: agora })
      .where(and(eq(parceiros.id, sessao.parceiroId), isNull(parceiros.boasVindasEm)))
      .returning({ id: parceiros.id });
    if (gravou.length === 0) return;
    await tx.insert(parceiroInteracoes).values({
      parceiroId: sessao.parceiroId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: "Parceiro entrou no portal e viu as boas-vindas.",
      metadata: { kind: "boas_vindas_vista" },
    });
  });
  return NextResponse.json({ ok: true });
}
