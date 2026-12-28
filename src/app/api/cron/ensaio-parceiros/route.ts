import { NextResponse, type NextRequest } from "next/server";

import { erroSemDados } from "@/lib/parceiros/cadastro";
import { interpretarMensagem } from "@/lib/whatsapp/parceiros/ia";
import type { PedidoLeitura } from "@/lib/whatsapp/parceiros/tipos";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// TEMPORÁRIA (28/12/2026): ensaio da leitura da IA na conversa de parceiros,
// com mensagens inventadas. Não grava nem envia nada. Apagar depois do ensaio.
export async function POST(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const p = (await request.json().catch(() => null)) as PedidoLeitura | null;
  if (!p || typeof p.mensagem !== "string" || typeof p.contexto !== "string" || !Array.isArray(p.historico)) {
    return NextResponse.json({ error: "inválido" }, { status: 400 });
  }
  try {
    return NextResponse.json(await interpretarMensagem(p));
  } catch (e) {
    return NextResponse.json({ error: erroSemDados(e) }, { status: 502 });
  }
}
