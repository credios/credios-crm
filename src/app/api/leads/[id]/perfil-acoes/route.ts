import { eq } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { interacoes, leads } from "../../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { validarLead } from "@/lib/leads/validacao";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";
import { talvezEnviarSimulacao } from "@/lib/whatsapp/simulacao";

type Ctx = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ acao: z.enum(["assumir", "validar", "simulacao"]) });

/** Ações do consultor sobre um lead de Perfil A. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const [lead] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!checkPermission(user, "lead.update", { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = corpoSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "ação inválida" }, { status: 400 });
  }
  const { acao } = parsed.data;

  if (acao === "assumir") {
    await db.insert(interacoes).values({
      leadId: id,
      autorId: user.id,
      tipo: "evento_sistema",
      conteudo: `${user.nome} assumiu o atendimento.`,
      metadata: { assumiu: true } as never,
    });
    await cederVezAoHumano(id, "contato_manual", { assumiu: true });
  }

  if (acao === "validar") {
    const r = await validarLead(lead, user.id);
    if (!r.ok) return NextResponse.json({ error: r.motivo }, { status: 409 });
  }

  if (acao === "simulacao") {
    const phone = (lead.whatsapp ?? "").replace(/\D/g, "");
    const enviada = phone ? await talvezEnviarSimulacao(phone, id, { forcar: true }) : false;
    if (!enviada) {
      return NextResponse.json(
        {
          error:
            "A simulação não foi enviada. O WhatsApp só aceita o PDF até 24 h depois da última mensagem do cliente, e ela não se repete.",
        },
        { status: 409 },
      );
    }
  }

  const meta = extractRequestMeta(request);
  after(() => logAction(null, user.id, "lead_editado", "lead", id, { acao }, meta));
  return NextResponse.json({ ok: true });
}
