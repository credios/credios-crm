import { and, eq, gte, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { interacoes } from "../../../../../../db/schema";
import { db } from "@/lib/db";
import { resolvePortalToken } from "@/lib/portal/token";

type Ctx = { params: Promise<{ token: string }> };

/** "Terminei por agora": registra para o consultor (no máximo uma vez a cada 12 h). */
export async function POST(_request: NextRequest, { params }: Ctx) {
  const { token } = await params;
  const leadId = await resolvePortalToken(token);
  if (!leadId) return NextResponse.json({ error: "link inválido ou expirado" }, { status: 401 });
  const [ja] = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'portal_terminou'`,
        gte(interacoes.criadoEm, sql`now() - interval '12 hours'`),
      ),
    )
    .limit(1);
  if (!ja) {
    await db.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: "O cliente avisou na página de documentos que mandou o que tinha por agora.",
      metadata: { kind: "portal_terminou", canal: "portal" } as never,
    });
  }
  return NextResponse.json({ ok: true });
}
