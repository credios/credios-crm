import { NextResponse } from "next/server";

import { getAppUser } from "@/lib/auth/get-app-user";
import { pendenciasDaTela } from "@/lib/reunioes/pendentes";

export const dynamic = "force-dynamic";

/** Reuniões que terminaram sem registro (a tela pergunta a cada minuto). */
export async function GET() {
  const user = await getAppUser();
  if (!user || !user.ativo) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await pendenciasDaTela(user), { headers: { "cache-control": "no-store" } });
}
