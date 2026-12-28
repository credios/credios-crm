import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { parceirosConfig, users } from "../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { parceirosConfigSchema } from "@/lib/validators/parceiros-config";

// PATCH /api/parceiros/configuracoes — chaves do módulo de parceiros, contato
// do relacionamento, Heloísa para parceiros, cadastro aberto e aviso de volume
// em CPF. Admin.
export async function PATCH(request: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = parceirosConfigSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    // Só mensagens nossas, em português; o resto é pedido malformado.
    const nossa = parsed.error.issues.find((i) => i.code === "custom" || i.code.startsWith("too_"));
    return NextResponse.json({ error: nossa?.message ?? "dados inválidos" }, { status: 400 });
  }
  if (parsed.data.relacionamentoUserId) {
    const [u] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, parsed.data.relacionamentoUserId), eq(users.ativo, true)))
      .limit(1);
    if (!u) {
      return NextResponse.json({ error: "Escolha uma pessoa ativa no CRM." }, { status: 400 });
    }
  }
  await db
    .insert(parceirosConfig)
    .values({ id: 1, ...parsed.data, updatedBy: user.id })
    .onConflictDoUpdate({
      target: parceirosConfig.id,
      set: { ...parsed.data, updatedAt: new Date(), updatedBy: user.id },
    });
  // `recurso_id` é uuid: com o texto "parceiros" o registro falhava em silêncio.
  await logAction(null, user.id, "parceiros_config_editada", "configuracao", null, parsed.data,
    extractRequestMeta(request));
  const [c] = await db.select().from(parceirosConfig).where(eq(parceirosConfig.id, 1)).limit(1);
  return NextResponse.json({ data: c });
}
