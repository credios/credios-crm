import "server-only";

// Pedido de remarcação feito PELA CREDIOS (recesso, imprevisto): a Heloísa pede
// desculpas, oferece os dias e, quando o cliente responder, marca de novo pela
// fase "agendando". Owner, 24/12/2026 (reunião marcada num dia sem expediente).

import { and, eq, sql } from "drizzle-orm";

import { interacoes, leads, reunioes, users } from "../../../db/schema";
import { aoMudarStatusCadencia } from "@/lib/cadencia/engine";
import { desfechoReuniaoMoveLead, etapaSemReuniao } from "@/lib/cadencia/tipos";
import { db } from "@/lib/db";
import { sendReuniaoConsultorEmail } from "@/lib/notifications/email";
import { aceitaContatoAutomatizado } from "@/lib/produtos";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { enviarTemplateWhatsApp } from "@/lib/whatsapp/meta";

import { cancelarReuniao, reuniaoAtivaDoLead } from "./agendar";
import { textoPedidoRemarcacao, variaveisPedidoRemarcacao } from "./pedir-remarcacao-texto";

/** Modelo aprovado no Meta (utilidade, pt_BR) — vale com a janela de 24h fechada. */
const MODELO = "pedido_remarcacao_reuniao";
const KIND = "pedido_remarcacao";

export type ResultadoPedido = { ok: true; texto: string } | { ok: false; motivo: string };

/**
 * Pede ao cliente para remarcar a reunião `reuniaoId`. `opcoes`: os dias
 * oferecidos, como vão no texto ("segunda (28/12), terça (29/12) ou ...").
 * Só cancela a reunião depois que o Meta aceitou a mensagem: falhou o envio,
 * nada muda e dá pra tentar de novo.
 */
export async function pedirRemarcacao(reuniaoId: string, opcoes: string): Promise<ResultadoPedido> {
  const [r] = await db
    .select({ inicio: reunioes.inicio, leadId: reunioes.leadId, consultorId: reunioes.consultorId })
    .from(reunioes)
    .where(eq(reunioes.id, reuniaoId))
    .limit(1);
  if (!r) return { ok: false, motivo: "reunião não encontrada" };
  const ativa = await reuniaoAtivaDoLead(r.leadId);
  if (ativa?.reuniaoId !== reuniaoId) return { ok: false, motivo: "a reunião não está mais agendada" };

  const [lead] = await db.select().from(leads).where(eq(leads.id, r.leadId)).limit(1);
  const [consultor] = r.consultorId
    ? await db
        .select({ id: users.id, nome: users.nome, email: users.email })
        .from(users)
        .where(and(eq(users.id, r.consultorId), eq(users.ativo, true)))
        .limit(1)
    : [];
  const fone = lead?.whatsapp?.replace(/\D/g, "") ?? "";
  if (!lead || !consultor) return { ok: false, motivo: "lead ou consultor não encontrado" };
  if (!aceitaContatoAutomatizado(lead)) return { ok: false, motivo: "lead sem contato automatizado" };
  if (["fechado", "perdido", "desqualificado"].includes(lead.status)) {
    return { ok: false, motivo: "lead encerrado" };
  }
  if (fone.length < 10) return { ok: false, motivo: "lead sem WhatsApp" };
  if (await contatoBloqueado(fone)) return { ok: false, motivo: "o cliente pediu para não receber mensagens" };

  const [jaPediu] = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, lead.id),
        sql`${interacoes.metadata} ->> 'kind' = ${KIND}`,
        sql`${interacoes.metadata} ->> 'reuniaoId' = ${reuniaoId}`,
      ),
    )
    .limit(1);
  if (jaPediu) return { ok: false, motivo: "mensagem já enviada para esta reunião" };

  const vars = variaveisPedidoRemarcacao({
    leadNome: lead.nome,
    inicio: r.inicio,
    consultorNome: consultor.nome,
    opcoes,
  });
  const env = await enviarTemplateWhatsApp(fone, MODELO, "pt_BR", vars);
  if (!env.ok) return { ok: false, motivo: env.error ?? "o Meta recusou o envio" };

  const texto = textoPedidoRemarcacao(vars);
  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId: null,
    tipo: "whatsapp_enviado",
    conteudo: texto,
    metadata: {
      canal: "whatsapp_ia",
      automatico: true,
      kind: KIND,
      reuniaoId,
      wamid: env.id ?? null,
    } as never,
  });

  await cancelarReuniao(reuniaoId);

  // "agendando": a resposta do cliente cai na oferta de horários do consultor.
  // Sem reunião marcada o lead volta a esperar resposta, pra cadência cobrar se
  // ele não responder; quem já conversou ou avançou no funil mantém o status.
  const etapa = etapaSemReuniao(lead.status);
  const deveVoltar = desfechoReuniaoMoveLead(lead.status) && lead.status !== etapa;
  await db
    .update(leads)
    .set({
      ...(deveVoltar ? { status: etapa } : {}),
      consultorId: consultor.id,
      qualifWhatsappStatus: "agendando",
    })
    .where(eq(leads.id, lead.id));
  if (deveVoltar) {
    await db.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "mudanca_status",
      conteudo: `Status alterado de ${lead.status} para ${etapa} (reunião desmarcada pela Credios, aguardando novo horário)`,
      metadata: {
        de: lead.status,
        para: etapa,
        canal: "whatsapp_ia",
        automatico: true,
        reuniao_cancelada: true,
      } as never,
    });
    await aoMudarStatusCadencia(lead.id, etapa);
  }

  await sendReuniaoConsultorEmail({
    to: consultor.email,
    consultorNome: consultor.nome,
    lead,
    quando: ativa.rotulo,
    meetLink: null,
    tipo: "cancelada",
  }).catch((e) => console.error("[pedir-remarcacao] email pro consultor falhou:", e));

  return { ok: true, texto };
}
