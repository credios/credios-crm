import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { leads } from "../../../../../db/schema";
import { db } from "@/lib/db";
import { devolverConferencia } from "@/lib/piloto/conferencia";
import { acompanhar, aindaNoPiloto, leadsNoPiloto, marcosDoPiloto } from "@/lib/piloto/lembretes";
import { avisarNovidades } from "@/lib/piloto/novidades";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** O cliente manda vários arquivos em sequência: responde depois do último. */
const SILENCIO_MS = 8 * 60_000;
const LOTE = 100;

/**
 * Cron (Vercel, a cada 5 min): acompanha quem escolheu o atendimento por IA.
 *  - conta ao cliente o que chegou e o que falta, 8 min depois do último arquivo;
 *  - conta quando o pedido foi para um banco ou chegou uma proposta;
 *  - lembra dos documentos (3 vezes, em horário de expediente);
 *  - devolve ao consultor quem parou de responder;
 *  - avisa quando um caso completo fica parado sem envio ao banco.
 */
export async function GET(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }
  // Sem conferir a chave aqui: desligada, `aindaNoPiloto` grava a saída de cada
  // um e avisa o consultor. Parar antes deixaria o cliente esperando a Heloísa.
  const ids = await leadsNoPiloto(LOTE);
  const feito: Record<string, number> = {};
  for (const id of ids) {
    try {
      const [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
      if (!lead) continue;
      if (!(await aindaNoPiloto(lead))) {
        feito.saiu = (feito.saiu ?? 0) + 1;
        continue;
      }
      const m = await marcosDoPiloto(id);
      const novidade = m.ultimoArquivo && (!m.ultimaConferencia || m.ultimoArquivo > m.ultimaConferencia);
      if (novidade && Date.now() - m.ultimoArquivo!.getTime() >= SILENCIO_MS && (await devolverConferencia(id))) {
        feito.conferencia = (feito.conferencia ?? 0) + 1;
        continue;
      }
      if (await avisarNovidades(lead)) {
        feito.andamento = (feito.andamento ?? 0) + 1;
        continue;
      }
      const passo = await acompanhar(lead, m);
      if (passo) feito[passo] = (feito[passo] ?? 0) + 1;
    } catch (e) {
      console.error(`[cron piloto-ia] lead ${id} falhou:`, e);
    }
  }
  console.log(`[cron piloto-ia] leads=${ids.length} ${JSON.stringify(feito)}`);
  return NextResponse.json({ ok: true, leads: ids.length, feito });
}
