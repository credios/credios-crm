import "server-only";

import { and, eq } from "drizzle-orm";

import { interacoes, leads as leadsTable, reunioes, users } from "../../../db/schema";
import { reagendarPorInteracao } from "@/lib/cadencia/engine";
import { atualizarHorarioEvento, criarEvento, EventoNaoExiste } from "@/lib/calendar/google";
import { db } from "@/lib/db";
import { avisarConsultorReuniao } from "@/lib/notifications/aviso-reuniao-consultor";
import { eventoDaReuniao, rotuloReuniao } from "@/lib/sdr/agendar";
import { marcadaEmCimaDaHora } from "@/lib/sdr/lembrete-texto";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";

import { duracaoDaReuniao } from "./horario";

type Reuniao = typeof reunioes.$inferSelect;
type Lead = typeof leadsTable.$inferSelect;

export type HorarioMudado =
  | { ok: true; rotulo: string; meetLink: string | null; linkNovo: boolean }
  | { ok: false; motivo: "agenda" | "mudou" };

/**
 * A equipe muda o horário de uma reunião marcada (owner, 28/12/2026). O evento
 * do consultor acompanha, com o mesmo link. Sem `avisarCliente`, NADA vai para
 * o cliente: nem o e-mail do Google, nem o lembrete de 1 hora antes. Google
 * primeiro: se ele recusar, o CRM não muda.
 */
export async function mudarHorarioDaReuniao(p: {
  reuniao: Reuniao;
  lead: Lead;
  novoInicio: Date;
  avisarCliente: boolean;
  autor: { id: string };
}): Promise<HorarioMudado> {
  const { reuniao, lead, novoInicio, avisarCliente, autor } = p;
  const novoFim = new Date(novoInicio.getTime() + duracaoDaReuniao(reuniao));
  const [consultor] = reuniao.consultorId
    ? await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, reuniao.consultorId))
        .limit(1)
    : [];

  let evento = { id: reuniao.googleEventId, link: reuniao.meetLink };
  if (consultor?.email) {
    try {
      evento = await moverNaAgenda(consultor.email, evento, lead, novoInicio, novoFim, avisarCliente);
    } catch (e) {
      console.error(`[reuniao] agenda recusou o novo horário da reunião ${reuniao.id}:`, e);
      return { ok: false, motivo: "agenda" };
    }
  }

  const agora = new Date();
  const rotulo = rotuloReuniao(novoInicio);
  const linkNovo = evento.link !== reuniao.meetLink;
  // Horário e linha do tempo juntos: a varredura de avisos ao consultor lê os
  // dois e não pode achar um sem o outro.
  const mudou = await db.transaction(async (tx) => {
    const [linha] = await tx
      .update(reunioes)
      .set({
        inicio: novoInicio,
        fim: novoFim,
        googleEventId: evento.id,
        meetLink: evento.link,
        lembreteEnviado: avisarCliente ? marcadaEmCimaDaHora(agora, novoInicio) : true,
        lembreteConsultorEnviado: false,
        updatedAt: agora,
      })
      .where(
        and(
          eq(reunioes.id, reuniao.id),
          eq(reunioes.status, "agendada"),
          eq(reunioes.inicio, reuniao.inicio),
        ),
      )
      .returning({ id: reunioes.id });
    if (!linha) return false;
    await tx.insert(interacoes).values({
      leadId: lead.id,
      autorId: autor.id,
      tipo: "reuniao",
      conteudo: [
        `📅 Reunião mudou de ${rotuloReuniao(reuniao.inicio)} para ${rotulo}.`,
        avisarCliente ? "O cliente recebe o novo horário." : "Sem aviso automático ao cliente.",
        ...(linkNovo && evento.link ? [`O link da videochamada mudou: ${evento.link}`] : []),
      ].join(" "),
      metadata: {
        reuniaoId: reuniao.id,
        consultorId: reuniao.consultorId,
        remarcada: true,
        marcada_por: autor.id === reuniao.consultorId ? "consultor" : "equipe",
        cliente_avisado: avisarCliente,
        de: reuniao.inicio.toISOString(),
        para: novoInicio.toISOString(),
      } as never,
    });
    return true;
  });

  if (!mudou) {
    // Registrada, cancelada ou mudada no mesmo instante: a agenda volta a
    // dizer o que o CRM diz.
    await voltarAgenda(reuniao, consultor?.email ?? null, evento.id);
    return { ok: false, motivo: "mudou" };
  }

  // Quem muda o horário já está falando com o cliente: a Heloísa sai (§16).
  await db.update(leadsTable).set({ ultimoContato: agora }).where(eq(leadsTable.id, lead.id));
  await cederVezAoHumano(lead.id, "contato_manual");
  await reagendarPorInteracao(lead.id);
  await resolveSlaAlertsForLead(lead.id).catch((e) => console.error("[reuniao] SLA não resolvido:", e));
  // Só sai quando quem mudou não é o consultor da reunião.
  await avisarConsultorReuniao(reuniao.id); // não lança

  return { ok: true, rotulo, meetLink: evento.link, linkNovo };
}

/** Move o evento; apagado (ou nunca criado) no Google, cria outro. */
async function moverNaAgenda(
  email: string,
  evento: { id: string | null; link: string | null },
  lead: Lead,
  inicio: Date,
  fim: Date,
  avisar: boolean,
): Promise<{ id: string | null; link: string | null }> {
  const [inicioISO, fimISO] = [inicio.toISOString(), fim.toISOString()];
  if (evento.id) {
    try {
      await atualizarHorarioEvento(email, evento.id, inicioISO, fimISO, { avisar });
      return evento;
    } catch (e) {
      if (!(e instanceof EventoNaoExiste)) throw e;
    }
  }
  const novo = await criarEvento({
    ...eventoDaReuniao(lead.nome),
    subject: email,
    inicioISO,
    fimISO,
    // Em silêncio, nem convidado: o cliente não recebe nada.
    convidados: avisar && lead.email ? [lead.email] : [],
    avisar,
  });
  return { id: novo.eventId, link: novo.meetLink };
}

async function voltarAgenda(reuniao: Reuniao, email: string | null, eventId: string | null) {
  if (!email || !eventId) return;
  try {
    const [atual] = await db.select().from(reunioes).where(eq(reunioes.id, reuniao.id)).limit(1);
    if (!atual) return;
    await atualizarHorarioEvento(email, eventId, atual.inicio.toISOString(), atual.fim.toISOString(), {
      avisar: false,
    });
  } catch (e) {
    console.error(`[reuniao] agenda da reunião ${reuniao.id} ficou fora do horário do CRM:`, e);
  }
}
