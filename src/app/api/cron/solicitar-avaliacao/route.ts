import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { solicitarAvaliacao } from "@/lib/avaliacao/solicitar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const corpo = z.object({
  leadId: z.string().uuid(),
  /** Sem `enviar: true`, só confere e devolve o texto. */
  enviar: z.boolean().default(false),
});

/**
 * Sob demanda (NÃO está no vercel.json): solicita a avaliação no Google a UM
 * cliente. Mesma proteção dos crons (Bearer CRON_SECRET).
 */
export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dados = corpo.safeParse(await request.json().catch(() => null));
  if (!dados.success) return NextResponse.json({ error: "dados inválidos" }, { status: 400 });

  const r = await solicitarAvaliacao(dados.data.leadId, !dados.data.enviar);
  console.log(`[solicitar-avaliacao] ${dados.data.leadId}: ${r.ok ? (r.enviado ? "enviado" : "conferido") : r.motivo}`);
  return NextResponse.json(r, { status: r.ok ? 200 : 409 });
}
