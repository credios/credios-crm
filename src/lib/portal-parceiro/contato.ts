import "server-only";

import { eq } from "drizzle-orm";

import { parceiros, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { quemFala } from "@/lib/leads/numero-consultor";
import { podeSerResponsavel } from "@/lib/parceiros/acesso";

/**
 * "Seu contato na Credios": o responsável pelo parceiro (a carteira). Só o
 * primeiro nome e o WhatsApp — o consultor de cada indicação continua oculto
 * no portal (CLAUDE.md §14). Null se não há responsável ativo.
 *
 * O WhatsApp é o número de trabalho; o do cadastro (`users.whatsapp`) recebe os
 * avisos internos e pode ser pessoal. Sem número de trabalho, sai só o nome.
 */
export async function contatoDoParceiro(
  parceiroId: string,
): Promise<{ nome: string; whatsapp: string | null } | null> {
  const [u] = await db
    .select({
      id: users.id,
      nome: users.nome,
      email: users.email,
      perfil: users.perfil,
      ativo: users.ativo,
      moduloParceiros: users.moduloParceiros,
    })
    .from(parceiros)
    .innerJoin(users, eq(users.id, parceiros.consultorId))
    .where(eq(parceiros.id, parceiroId))
    .limit(1);
  if (!u || !podeSerResponsavel(u)) return null;
  const { nome, numero } = quemFala(u);
  return { nome, whatsapp: numero ? `+${numero}` : null };
}
