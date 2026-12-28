import { NextResponse, type NextRequest } from "next/server";

import {
  ehSegundaEmBrasilia,
  enviarResumosSemanais,
  lembrarContratosParados,
  lembrarNotasFiscais,
} from "@/lib/parceiros/lembretes";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// GET /api/cron/parceiros-lembretes — uma vez por dia (9h10 de Brasília, depois
// que a rodada das 9h do heloisa-parceiros terminou: os dois não se atropelam):
// lembretes ao parceiro (contrato parado, nota fiscal) e, às segundas, o
// resumo semanal de cada carteira. Cada etapa falha sozinha.
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (process.env.NODE_ENV === "production") {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  const resultado: Record<string, number | string> = {};
  const etapa = async (nome: string, fn: () => Promise<number>) => {
    try {
      resultado[nome] = await fn();
    } catch (e) {
      console.error(`[cron/parceiros-lembretes] ${nome}:`, e);
      resultado[nome] = "erro";
    }
  };
  await etapa("contratos", lembrarContratosParados);
  await etapa("notasFiscais", lembrarNotasFiscais);
  if (ehSegundaEmBrasilia()) await etapa("resumosSemanais", enviarResumosSemanais);
  return NextResponse.json({ ok: true, ...resultado });
}
