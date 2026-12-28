import { after, NextResponse, type NextRequest } from "next/server";

import { logAction } from "@/lib/audit";
import { varrerAvisosDeLeadA } from "@/lib/notifications/aviso-lead-consultor";
import { varrerAvisosDeReuniao } from "@/lib/notifications/aviso-reuniao-consultor";
import { varrerReunioesSemRegistro } from "@/lib/notifications/aviso-reuniao-sem-registro";
import { varrerPromessas } from "@/lib/promessas/varrer";
import { checkSlaPrimeiroContato } from "@/lib/sla/check";
import { sendSlaAlertEmail } from "@/lib/sla/notify";
import { varrerAssistente } from "@/lib/whatsapp/assistente/responder";

export const dynamic = "force-dynamic";
// O assistente pode ler documentos e chamar a IA depois da resposta do cron.
export const maxDuration = 300;

/**
 * Cron handler chamado pelo Vercel Cron a cada 5min (vercel.json).
 * Em prod, valida `Authorization: Bearer ${CRON_SECRET}` injetado pelo Vercel.
 * Em dev (NODE_ENV != production) aceita sem auth pra facilitar curl.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  const isProd = process.env.NODE_ENV === "production";

  if (isProd) {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const result = await checkSlaPrimeiroContato();
  const avisosEnviados = await varrerAvisosDeLeadA().catch((e) => {
    console.error("[sla-check] varredura de avisos falhou:", e);
    return 0;
  });
  const avisosDeReuniao = await varrerAvisosDeReuniao().catch((e) => {
    console.error("[sla-check] varredura de avisos de reunião falhou:", e);
    return 0;
  });

  const reunioesSemRegistro = await varrerReunioesSemRegistro().catch((e) => {
    console.error("[sla-check] varredura de reuniões sem registro falhou:", e);
    return 0;
  });

  // Conversas com o assistente ligado em que a resposta não saiu.
  after(() => varrerAssistente().catch((e) => console.error("[sla-check] assistente falhou:", e)));

  // Horas combinadas com o cliente: lembra antes, cobra quando vence.
  const promessas = await varrerPromessas();

  if (result.newAlerts.length > 0) {
    after(() => sendSlaAlertEmail(result.newAlerts));
    after(() =>
      logAction(
        null,
        null,
        "sla_alertas_disparados",
        "sla_alertas",
        null,
        {
          count: result.newAlerts.length,
          evaluatedAt: result.evaluatedAt.toISOString(),
          leadIds: result.newAlerts.map((a) => a.leadId),
        },
      ),
    );
  }

  return NextResponse.json({
    ok: true,
    evaluatedAt: result.evaluatedAt.toISOString(),
    inBusinessHours: result.inBusinessHours,
    candidates: result.candidates,
    newAlerts: result.newAlerts.length,
    avisosEnviados,
    avisosDeReuniao,
    reunioesSemRegistro,
    promessas,
    alerts: result.newAlerts.map((a) => ({
      alertaId: a.alertaId,
      leadId: a.leadId,
      leadNome: a.leadNome,
    })),
  });
}
