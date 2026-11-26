import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { leads as leadsTable } from "../../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { gerarPreAnalise } from "@/lib/pre-analise/gerar";
import { ehCgi } from "@/lib/produtos";

export const dynamic = "force-dynamic";
// Leitura de todos os documentos essenciais pela IA pode levar um minuto ou mais.
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/leads/[id]/pre-analise — gera (ou refaz) a pré-análise de crédito
 * a partir dos documentos do lead. Só no CRM: marketing não acessa (documentos
 * e análise são telas operacionais, §5).
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.perfil === "marketing") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { id } = await params;
  const [lead] = await db
    .select({ consultorId: leadsTable.consultorId, produto: leadsTable.produto })
    .from(leadsTable)
    .where(eq(leadsTable.id, id))
    .limit(1);
  if (!lead) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!checkPermission(user, "lead.read", { type: "lead", consultorId: lead.consultorId })) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!ehCgi(lead)) {
    return NextResponse.json({ error: "Pré-análise disponível apenas para CGI." }, { status: 422 });
  }

  try {
    const r = await gerarPreAnalise(id, { origem: "manual", solicitadoPor: user.id });
    if (!r) {
      return NextResponse.json(
        { error: "Nenhum documento essencial legível no lead ainda." },
        { status: 422 },
      );
    }
    await logAction(null, user.id, "pre_analise_gerada", "lead", id, { semaforo: r.semaforo }, extractRequestMeta(request));
    return NextResponse.json({ ok: true, semaforo: r.semaforo });
  } catch (e) {
    console.error("[pre-analise] manual falhou:", e);
    return NextResponse.json({ error: "Não foi possível gerar a pré-análise agora." }, { status: 502 });
  }
}
