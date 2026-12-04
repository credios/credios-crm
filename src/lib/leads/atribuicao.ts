import "server-only";

import { eq } from "drizzle-orm";
import { after } from "next/server";

import { interacoes, leads as leadsTable, users as usersTable } from "../../../db/schema";
import { logAction } from "@/lib/audit";
import { db } from "@/lib/db";
import { sendLeadAssignedEmail, sendReuniaoConsultorEmail } from "@/lib/notifications/email";
import { transferirReunioesDoLead } from "@/lib/sdr/agendar";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";

type Lead = typeof leadsTable.$inferSelect;
type Meta = { ip?: string | null; userAgent?: string | null };

export type ResultadoReatribuicao =
  | { ok: true; lead: Lead }
  | { ok: false; status: 400 | 404; erro: string };

/**
 * Reatribui um lead (ou devolve ao pool, com `consultorId` null). Usada pela
 * rota de atribuição do lead e pela transferência de parceiro — mesmo efeito
 * nos dois caminhos: reuniões abertas vão junto, a Heloísa cede a vez, o novo
 * consultor recebe e-mail, e fica o rastro na timeline e no audit log.
 *
 * Quem chama confere a permissão.
 */
export async function reatribuirLead(input: {
  leadId: string;
  consultorId: string | null;
  autor: { id: string; nome?: string };
  meta?: Meta;
  /** Texto extra na timeline (ex.: "transferência do parceiro X"). */
  motivo?: string;
  /** Sem e-mail ao novo consultor (ex.: lote — o resumo vai por outro canal). */
  silencioso?: boolean;
}): Promise<ResultadoReatribuicao> {
  const { leadId, consultorId, autor } = input;
  const [existing] = await db.select().from(leadsTable).where(eq(leadsTable.id, leadId)).limit(1);
  if (!existing) return { ok: false, status: 404, erro: "not found" };

  let alvo: { id: string; nome: string; email: string; ativo: boolean } | null = null;
  if (consultorId) {
    const [t] = await db
      .select({
        id: usersTable.id,
        nome: usersTable.nome,
        email: usersTable.email,
        ativo: usersTable.ativo,
      })
      .from(usersTable)
      .where(eq(usersTable.id, consultorId))
      .limit(1);
    if (!t || !t.ativo) return { ok: false, status: 400, erro: "consultor inválido ou inativo" };
    alvo = t;
  }

  const now = new Date();
  const [updated] = await db
    .update(leadsTable)
    .set({
      consultorId,
      atribuidoEm: consultorId ? now : null,
      atribuidoPor: consultorId ? autor.id : null,
    })
    .where(eq(leadsTable.id, leadId))
    .returning();

  await db.insert(interacoes).values({
    leadId,
    autorId: autor.id,
    tipo: "mudanca_atribuicao",
    conteudo: consultorId
      ? `Lead atribuído (de ${existing.consultorId ?? "pool"} para ${consultorId})${input.motivo ? ` — ${input.motivo}` : ""}`
      : `Lead movido para pool não-atribuído${input.motivo ? ` — ${input.motivo}` : ""}`,
    metadata: {
      de: existing.consultorId,
      para: consultorId,
      ...(input.motivo ? { motivo: input.motivo } : {}),
    } as never,
  });

  // Reatribuição PARA alguém = atendimento humano assumiu → Heloísa cede a
  // vez (conversa ativa) e o proativo fica selado (regra 17/07/2026). Mover
  // pro pool não conta: ninguém assumiu.
  if (consultorId) await cederVezAoHumano(leadId, "atribuicao_manual").catch(() => {});

  after(() =>
    logAction(
      null,
      autor.id,
      "lead_atribuido",
      "lead",
      leadId,
      { de: existing.consultorId, para: consultorId, ...(input.motivo ? { motivo: input.motivo } : {}) },
      input.meta ?? {},
    ),
  );

  if (alvo && alvo.email && alvo.id !== existing.consultorId) {
    // As reuniões ABERTAS do lead vão junto (o card de desfecho cai na Mesa do
    // novo consultor; as futuras mudam de agenda no Google, mesmo Meet).
    // Best-effort: falha aqui não desfaz a reatribuição.
    const transferidas = await transferirReunioesDoLead(leadId, alvo).catch((e) => {
      console.error("[atribuicao] transferir reuniões falhou:", e);
      return [];
    });
    const destino = alvo;
    after(async () => {
      if (!input.silencioso) await sendLeadAssignedEmail(updated!, destino.email, destino.nome);
      for (const t of transferidas.filter((x) => x.futura)) {
        await sendReuniaoConsultorEmail({
          to: destino.email,
          consultorNome: destino.nome,
          lead: updated!,
          quando: t.rotulo,
          meetLink: t.meetLink,
          tipo: "agendada",
        }).catch((e) => console.error("[atribuicao] email reunião falhou:", e));
      }
    });
  }

  return { ok: true, lead: updated! };
}
