import { NextResponse, type NextRequest } from "next/server";

import { leadsComArquivoSemLeitura, leadsComEsperaDePaginasVencida, lerEConferir } from "@/lib/portal/leitura";
import { leadsAguardandoPreAnalise, preAnaliseAutomatica } from "@/lib/pre-analise/gerar";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Cron (Vercel, a cada 30 min — vercel.json): rede de segurança. O WhatsApp já
 * gera a pré-análise quando a documentação essencial completa; aqui entra quem
 * ficou pra trás — falha ou tempo estourado (evento alerta_documentos_completos
 * sem pré-análise depois). Poucos por rodada (leitura pesada);
 * desiste de um lead depois de 3 falhas. Também lê os arquivos mandados pela
 * página de documentos que ficaram sem leitura.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (process.env.NODE_ENV === "production") {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  let lidos = 0;
  const conferir = new Set([
    ...(await leadsComArquivoSemLeitura(3).catch(() => [] as string[])),
    ...(await leadsComEsperaDePaginasVencida(10).catch(() => [] as string[])),
  ]);
  for (const id of conferir) {
    lidos += await lerEConferir(id).catch((e) => {
      console.error("[cron pre-analise] leitura falhou:", id, e);
      return 0;
    });
  }

  const ids = await leadsAguardandoPreAnalise(2);
  const feitos: { id: string; semaforo: string | null }[] = [];
  for (const id of ids) {
    feitos.push({ id, semaforo: await preAnaliseAutomatica(id) });
  }
  console.log(`[cron pre-analise] processados=${feitos.length} arquivos_lidos=${lidos}`);
  return NextResponse.json({ ok: true, feitos, lidos });
}
