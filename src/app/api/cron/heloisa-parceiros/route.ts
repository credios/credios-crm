import { NextResponse, type NextRequest } from "next/server";

import { erroSemDados } from "@/lib/parceiros/cadastro";
import { lembrarConversasParadas } from "@/lib/whatsapp/parceiros";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// GET /api/cron/heloisa-parceiros, de hora em hora: responde a mensagem de
// parceiro que ficou sem resposta e lembra quem parou no meio do cadastro. A
// própria função respeita a chave e o horário comercial.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (process.env.NODE_ENV === "production") {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  try {
    return NextResponse.json({ ok: true, enviados: await lembrarConversasParadas() });
  } catch (e) {
    console.error("[cron/heloisa-parceiros]", erroSemDados(e));
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
