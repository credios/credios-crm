import { eq } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { interacoes, leads } from "../../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { liberarContato } from "@/lib/whatsapp/bloqueio";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";

type Ctx = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ acao: z.enum(["assumir", "liberar_mensagens"]) });

/**
 * O consultor avisa que assumiu o lead (a Heloísa sai), ou volta a permitir as
 * mensagens automáticas de quem tinha pedido para parar.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!checkPermission(user, "lead.update", { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = corpoSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ação inválida" }, { status: 400 });
  }
  const { acao } = parsed.data;

  if (acao === "liberar_mensagens") {
    await liberarContato(lead, user);
  } else {
    await db.insert(interacoes).values({
      leadId: id,
      autorId: user.id,
      tipo: "evento_sistema",
      conteudo: `${user.nome} assumiu o atendimento.`,
      metadata: { assumiu: true } as never,
    });
    await cederVezAoHumano(id, "contato_manual");
  }

  const meta = extractRequestMeta(request);
  after(() => logAction(null, user.id, "lead_editado", "lead", id, { acao }, meta));
  return NextResponse.json({ ok: true });
}
