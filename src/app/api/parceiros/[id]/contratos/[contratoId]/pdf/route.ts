import { NextResponse, type NextRequest } from "next/server";

import { eq } from "drizzle-orm";

import { parceiros } from "../../../../../../../../db/schema";
import { getAppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { podeGerirParceiro } from "@/lib/parceiros/acesso";
import { pdfDoContrato } from "@/lib/portal-parceiro/contrato/servico";

type Ctx = { params: Promise<{ id: string; contratoId: string }> };

// GET — quem gere o parceiro baixa o contrato dele (via final se concluído).
export async function GET(_request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id, contratoId } = await params;
  const [p] = await db
    .select({ consultorId: parceiros.consultorId })
    .from(parceiros)
    .where(eq(parceiros.id, id))
    .limit(1);
  if (!p || !podeGerirParceiro(user, p)) {
    return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  }
  const pdf = await pdfDoContrato(contratoId, id);
  if (!pdf) return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  return new Response(new Uint8Array(pdf.bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${pdf.nome}"`,
      "cache-control": "private, no-store",
    },
  });
}
