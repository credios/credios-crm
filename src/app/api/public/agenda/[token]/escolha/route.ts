import { eq } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { leads } from "../../../../../../../db/schema";
import { corsAgenda } from "@/lib/agenda/cors";
import { validarAgendaToken } from "@/lib/agenda/token";
import { db } from "@/lib/db";
import { avisarEscolhaIa } from "@/lib/piloto/avisos";
import { entrarNoPiloto, sairDoPiloto } from "@/lib/piloto/ia";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { isSystemTerminal } from "@/lib/status/canonical";
import { registrarEventoUnico } from "@/lib/whatsapp/alertas";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };

const corpoSchema = z.object({ escolha: z.enum(["ia", "consultor"]) });

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsAgenda(request) });
}

/**
 * O que o cliente escolheu na tela final da simulação: seguir com a Heloísa ou
 * falar com o consultor. O site chama no clique e não espera a resposta: quem
 * abriu o WhatsApp e não mandou a mensagem também fica registrado.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const headers = corsAgenda(request);
  if (!rateLimit(`agenda-escolha:${clientIp(request.headers)}`, 20, 60_000)) {
    return NextResponse.json({ error: "rate limited" }, { status: 429, headers });
  }

  const { token } = await params;
  const leadId = validarAgendaToken(token);
  if (!leadId) return NextResponse.json({ error: "not found" }, { status: 404, headers });
  const corpo = corpoSchema.safeParse(await request.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ error: "payload inválido" }, { status: 400, headers });

  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead || isSystemTerminal(lead.status)) {
    return NextResponse.json({ error: "not found" }, { status: 404, headers });
  }

  if (corpo.data.escolha === "ia") {
    const entrou = await entrarNoPiloto(lead, "site");
    if (entrou) after(() => avisarEscolhaIa(lead, ""));
    return NextResponse.json({ ok: true }, { headers });
  }
  await sairDoPiloto(lead, "escolheu_consultor");
  await registrarEventoUnico(
    lead.id,
    "piloto_escolheu_consultor",
    "O cliente preferiu falar com o consultor na tela final da simulação.",
    { canal: "site" },
  );
  return NextResponse.json({ ok: true }, { headers });
}
