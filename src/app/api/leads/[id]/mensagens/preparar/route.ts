import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { leads as leadsTable } from "../../../../../../../db/schema";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { textoFinal } from "@/lib/mensagens/texto-final";

type Ctx = { params: Promise<{ id: string }> };

/**
 * O texto pronto para copiar ou ajustar, com os links feitos para este cliente
 * (agenda e portal de documentos). Não registra contato: copiar não é enviar.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "not found" }, { status: 404 });
  const [lead] = await db.select().from(leadsTable).where(eq(leadsTable.id, id)).limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!checkPermission(user, "interacao.create", { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = z.object({ templateId: z.uuid() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Solicitação inválida. Atualize a página." }, { status: 400 });
  }
  const final = await textoFinal(lead, user, { templateId: parsed.data.templateId, confirmar: true });
  return final.ok
    ? NextResponse.json({ data: { texto: final.texto } })
    : NextResponse.json(final.corpo, { status: final.status });
}
