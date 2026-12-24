import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { pedirRemarcacao } from "@/lib/sdr/pedir-remarcacao";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const corpo = z.object({
  reuniaoId: z.string().uuid(),
  /** Dias oferecidos, como vão no texto ao cliente. */
  opcoes: z.string().trim().min(5).max(120),
});

/**
 * Sob demanda (NÃO está no vercel.json): a Heloísa pede ao cliente para
 * remarcar UMA reunião que a Credios não vai poder fazer. Mesma proteção dos
 * crons (Bearer CRON_SECRET).
 */
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dados = corpo.safeParse(await request.json().catch(() => null));
  if (!dados.success) return NextResponse.json({ error: "dados inválidos" }, { status: 400 });

  const r = await pedirRemarcacao(dados.data.reuniaoId, dados.data.opcoes);
  console.log(`[pedir-remarcacao] ${dados.data.reuniaoId}: ${r.ok ? "enviado" : r.motivo}`);
  return NextResponse.json(r, { status: r.ok ? 200 : 409 });
}
