import "server-only";

import { NextResponse } from "next/server";

import { getAppUser, type AppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";

/**
 * Caixa de entrada do WhatsApp: só admin ativo (decisão do owner, 04/12/2026).
 * O 2FA já é barrado no middleware para toda rota /api.
 */
export async function adminDaCaixa(): Promise<{ user: AppUser } | { resposta: NextResponse }> {
  const user = await getAppUser();
  if (!user) return { resposta: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  if (!user.ativo || !isAdmin(user)) {
    return { resposta: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  return { user };
}

/** Respostas desta API nunca vão para cache (conteúdo de conversa). */
export const SEM_CACHE = { "Cache-Control": "private, no-store" } as const;
