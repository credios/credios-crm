// "Lead validado" (métrica de decisão da campanha): Perfil A, score ≥ 650, nenhum
// impeditivo e valores confirmados — pela Heloísa (qualificação aprovada) ou
// pela reunião realizada. Sem botão nem selo na tela: é só um carimbo para
// medir a campanha. Marca uma vez. A Meta não é avisada: o carimbo depende do
// score (src/lib/capi/regras.ts).

import { and, eq, isNull } from "drizzle-orm";
import type { InferSelectModel } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { calcularPerfil, ehPerfilA } from "@/lib/leads/perfil";
import { SCORE_MINIMO_REUNIAO } from "@/lib/politica-credito";
import { ehCgi } from "@/lib/produtos";
import { ultimaConsultaScore } from "@/lib/score/directd";

type Lead = InferSelectModel<typeof leads>;

export type ResultadoValidacao =
  | { ok: true }
  | { ok: false; motivo: string };

export async function validarLead(
  lead: Lead,
  autorId: string | null,
): Promise<ResultadoValidacao> {
  if (!ehCgi(lead)) return { ok: false, motivo: "A validação vale só para CGI." };
  if (lead.validadoEm) return { ok: true };
  if (!ehPerfilA(calcularPerfil(lead))) {
    return { ok: false, motivo: "A validação vale só para os perfis A e AA." };
  }
  if (lead.status === "desqualificado") {
    return { ok: false, motivo: "Lead desqualificado não pode ser validado." };
  }
  const score = (await ultimaConsultaScore(lead.id))?.score ?? null;
  if (score == null) {
    return { ok: false, motivo: "Ainda não há score consultado para este lead." };
  }
  if (score < SCORE_MINIMO_REUNIAO) {
    return { ok: false, motivo: `Score ${score} abaixo de ${SCORE_MINIMO_REUNIAO}.` };
  }

  const [marcado] = await db
    .update(leads)
    .set({ validadoEm: new Date(), validadoPor: autorId })
    .where(and(eq(leads.id, lead.id), isNull(leads.validadoEm)))
    .returning();
  if (!marcado) return { ok: true }; // outra execução marcou antes

  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId,
    tipo: "evento_sistema",
    conteudo: autorId
      ? "Lead validado na reunião (score, imóvel e valores confirmados)."
      : "Lead validado: a Heloísa confirmou os valores e o score passa da política.",
    metadata: { kind: "lead_validado", score } as never,
  });
  return { ok: true };
}
