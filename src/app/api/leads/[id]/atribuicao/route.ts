import { NextResponse, type NextRequest } from "next/server";

import { extractRequestMeta } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { maskLeadForPerfil } from "@/lib/auth/mascaramento";
import { checkPermission } from "@/lib/auth/permissions";
import { reatribuirLead } from "@/lib/leads/atribuicao";
import { reassignSchema } from "@/lib/validators/lead";

type Ctx = { params: Promise<{ id: string }> };

// A lógica (reuniões, Heloísa, e-mail, timeline, audit) mora em
// src/lib/leads/atribuicao.ts — a transferência de parceiro usa a mesma.
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!checkPermission(user, "lead.assign")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  const parsed = reassignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", details: parsed.error.issues },
      { status: 400 },
    );
  }

  const r = await reatribuirLead({
    leadId: id,
    consultorId: parsed.data.consultorId,
    autor: { id: user.id, nome: user.nome },
    meta: extractRequestMeta(request),
  });
  if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status });
  return NextResponse.json({ data: maskLeadForPerfil(r.lead, user.perfil) });
}
