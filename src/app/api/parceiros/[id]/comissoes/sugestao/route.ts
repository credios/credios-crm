import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { leads } from "../../../../../../../db/schema";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { sugestaoDeComissao } from "@/lib/parceiros/comissoes";
import { ehProdutoContrato } from "@/lib/portal-parceiro/contrato/modelo";

type Ctx = { params: Promise<{ id: string }> };

const uuid = z.string().uuid();

// GET /api/parceiros/[id]/comissoes/sugestao?leadId= — percentual e valor que
// "Registrar comissão" sugere para uma operação deste parceiro. Só admin (traz
// valor); nada é gravado. `conferir`: há contrato, mas o percentual não se lê.
export async function GET(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { id } = await params;
  const leadId = request.nextUrl.searchParams.get("leadId");
  if (!uuid.safeParse(id).success || !uuid.safeParse(leadId).success) {
    return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  }
  const [lead] = await db
    .select({ produto: leads.produto })
    .from(leads)
    .where(and(eq(leads.id, leadId!), eq(leads.parceiroId, id)))
    .limit(1);
  if (!lead) return NextResponse.json({ error: "não encontrado" }, { status: 404 });

  const data = await sugestaoDeComissao(leadId!);
  return NextResponse.json({
    data,
    // O lead é deste parceiro e o produto paga comissão: sem sugestão, só resta
    // o contrato ilegível.
    conferir: !data && ehProdutoContrato(lead.produto),
  });
}
