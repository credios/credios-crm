import { NextResponse, type NextRequest } from "next/server";

import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { carregarReuniao } from "@/lib/reunioes/acesso";

type Ctx = { params: Promise<{ id: string }> };

/** "Preciso de 10 minutos" na tela travada: só deixa registrado quem saiu e quando. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const r = await carregarReuniao(id, user);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  await logAction(null, user.id, "reuniao_trava_adiada", "lead", r.lead.id, { reuniaoId: id }, extractRequestMeta(request));
  return NextResponse.json({ ok: true });
}
