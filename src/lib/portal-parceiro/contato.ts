import "server-only";

import { eq } from "drizzle-orm";

import { parceiros, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { podeSerResponsavel } from "@/lib/parceiros/acesso";

/**
 * "Seu contato na Credios": o responsável pelo parceiro (a carteira). Só o
 * primeiro nome e o WhatsApp — o consultor de cada indicação continua oculto
 * no portal (CLAUDE.md §14). Null se não há responsável ativo.
 */
export async function contatoDoParceiro(
  parceiroId: string,
): Promise<{ nome: string; whatsapp: string | null } | null> {
  const [u] = await db
    .select({
      id: users.id,
      nome: users.nome,
      whatsapp: users.whatsapp,
      perfil: users.perfil,
      ativo: users.ativo,
      moduloParceiros: users.moduloParceiros,
    })
    .from(parceiros)
    .innerJoin(users, eq(users.id, parceiros.consultorId))
    .where(eq(parceiros.id, parceiroId))
    .limit(1);
  if (!u || !podeSerResponsavel(u)) return null;
  return { nome: u.nome.trim().split(/\s+/)[0] || u.nome, whatsapp: u.whatsapp };
}
