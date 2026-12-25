import "server-only";

import { eq } from "drizzle-orm";

import { leads, reunioes } from "../../../db/schema";
import type { AppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

type Carregada =
  | { ok: true; reuniao: typeof reunioes.$inferSelect; lead: typeof leads.$inferSelect }
  | { ok: false; status: number; error: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Reunião + lead, para quem pode registrar: dono do lead, dono da reunião, gestão. */
export async function carregarReuniao(id: string, user: AppUser): Promise<Carregada> {
  if (!UUID.test(id)) return { ok: false, status: 404, error: "Reunião não encontrada." };
  const [linha] = await db
    .select({ reuniao: reunioes, lead: leads })
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
    .where(eq(reunioes.id, id))
    .limit(1);
  if (!linha) return { ok: false, status: 404, error: "Reunião não encontrada." };
  const pode =
    checkPermission(user, "lead.change_status", { type: "lead", consultorId: linha.lead.consultorId }) ||
    (user.ativo && user.perfil !== "marketing" && linha.reuniao.consultorId === user.id);
  if (!pode) return { ok: false, status: 403, error: "Esta reunião é de outra pessoa da equipe." };
  return { ok: true, ...linha };
}
