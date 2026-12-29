import "server-only";

import { eq } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";

/**
 * Guarda na ficha o telefone e o e-mail do cônjuge que o cliente informou. A
 * timeline diz que chegou, sem repetir o contato. Devolve se algo mudou.
 */
export async function registrarContatoConjuge(
  leadId: string,
  novo: { telefone: string | null; email: string | null },
  canal: "portal" | "whatsapp",
): Promise<boolean> {
  const [antes] = await db
    .select({ telefone: leads.conjugeWhatsapp, email: leads.conjugeEmail })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!antes) return false;
  const telefone = novo.telefone && novo.telefone !== antes.telefone ? novo.telefone : null;
  const email = novo.email && novo.email !== antes.email ? novo.email : null;
  if (!telefone && !email) return false;
  await db
    .update(leads)
    .set({
      ...(telefone ? { conjugeWhatsapp: telefone } : {}),
      ...(email ? { conjugeEmail: email } : {}),
      updatedAt: new Date(),
    })
    .where(eq(leads.id, leadId));
  const oQue = telefone && email ? "o telefone e o e-mail" : telefone ? "o telefone" : "o e-mail";
  const trocou = (telefone && antes.telefone) || (email && antes.email);
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "evento_sistema",
    conteudo: `O cliente ${trocou ? "corrigiu" : "informou"} ${oQue} do cônjuge ${
      canal === "portal" ? "na página de documentos" : "no WhatsApp"
    }. Está em Dados.`,
    metadata: {
      kind: "contato_conjuge_informado",
      canal,
      campos: [...(telefone ? ["telefone"] : []), ...(email ? ["email"] : [])],
      // Trocou por cima do que já havia: o anterior fica guardado.
      ...(trocou ? { anterior: { telefone: telefone ? antes.telefone : null, email: email ? antes.email : null } } : {}),
    } as never,
  });
  return true;
}
