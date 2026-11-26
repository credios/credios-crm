import { NextResponse, type NextRequest } from "next/server";

import {
  gerarPreAnalise,
  leadsAguardandoPreAnalise,
  registrarFalhaPreAnalise,
} from "@/lib/pre-analise/gerar";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Cron (Vercel, a cada 10 min — vercel.json): gera a pré-análise de quem
 * completou a documentação essencial (evento alerta_documentos_completos) e
 * ainda não tem pré-análise depois disso. Poucos por rodada (leitura pesada);
 * desiste de um lead depois de 3 falhas.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (process.env.NODE_ENV === "production") {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const ids = await leadsAguardandoPreAnalise(2);
  const feitos: { id: string; semaforo: string | null }[] = [];
  for (const id of ids) {
    try {
      const r = await gerarPreAnalise(id, { origem: "automatica" });
      if (!r) await registrarFalhaPreAnalise(id, "nenhum documento legível pra ler");
      feitos.push({ id, semaforo: r?.semaforo ?? null });
    } catch (e) {
      console.error("[cron pre-analise] falhou:", id, e);
      await registrarFalhaPreAnalise(id, e instanceof Error ? e.message : String(e)).catch(() => {});
      feitos.push({ id, semaforo: null });
    }
  }
  console.log(`[cron pre-analise] processados=${feitos.length}`);
  return NextResponse.json({ ok: true, feitos });
}
