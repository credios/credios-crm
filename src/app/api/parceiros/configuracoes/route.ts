import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { parceirosConfig } from "../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

const schema = z.object({
  condominioParaResponsavel: z.boolean().optional(),
  distribuirTriagem: z.boolean().optional(),
});

// PATCH /api/parceiros/configuracoes — chaves do módulo de parceiros. Admin.
export async function PATCH(request: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "dados inválidos" }, { status: 400 });
  await db
    .insert(parceirosConfig)
    .values({ id: 1, ...parsed.data, updatedBy: user.id })
    .onConflictDoUpdate({
      target: parceirosConfig.id,
      set: { ...parsed.data, updatedAt: new Date(), updatedBy: user.id },
    });
  void logAction(null, user.id, "parceiros_config_editada", "config", "parceiros", parsed.data,
    extractRequestMeta(request));
  const [c] = await db.select().from(parceirosConfig).where(eq(parceirosConfig.id, 1)).limit(1);
  return NextResponse.json({ data: c });
}
