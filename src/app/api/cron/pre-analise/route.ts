import { NextResponse, type NextRequest } from "next/server";

import { leadsAguardandoPreAnalise, preAnaliseAutomatica } from "@/lib/pre-analise/gerar";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Cron (Vercel, a cada 30 min — vercel.json): rede de segurança. O WhatsApp já
 * gera a pré-análise quando a documentação essencial completa; aqui entra quem
 * ficou pra trás — falha ou tempo estourado (evento alerta_documentos_completos
 * sem pré-análise depois). Poucos por rodada (leitura pesada);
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
    feitos.push({ id, semaforo: await preAnaliseAutomatica(id) });
  }
  console.log(`[cron pre-analise] processados=${feitos.length}`);
  return NextResponse.json({ ok: true, feitos });
}
