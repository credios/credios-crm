import { and, desc, eq, lt } from "drizzle-orm";

import { interacoes, reunioes, users as usersTable } from "../../../db/schema";
import {
  atualizarHorarioEvento,
  criarEvento,
  deletarEvento,
  EventoNaoExiste,
  moverEvento,
} from "@/lib/calendar/google";
import { db } from "@/lib/db";
import { marcadaEmCimaDaHora } from "./lembrete-texto";
import { avisarConsultorReuniao } from "@/lib/notifications/aviso-reuniao-consultor";
import { sairAoMarcarReuniao } from "@/lib/piloto/ia";
import { INICIO_OBRIGATORIO } from "@/lib/reunioes/desfecho";
import { consultarScoreLead } from "@/lib/score/directd";

const TZ = "America/Sao_Paulo";
const fmtData = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ,
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
export function rotuloReuniao(d: Date): string {
  const p = fmtData.formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("weekday")}, ${g("day")}/${g("month")} às ${g("hour")}:${g("minute")}`;
}

const DESCRICAO_REUNIAO =
  "Conversa rápida (10–15 min): conhecer o cliente, entender a necessidade, " +
  "explicar como a Credios trabalha e iniciar a busca pelo crédito com garantia de imóvel.";

export type DadosAgendamento = {
  leadId: string;
  leadNome: string;
  consultorId: string;
  consultorEmail: string;
  clienteEmail?: string | null;
  inicioISO: string;
  fimISO: string;
  /** Onde o cliente marcou (vai no aviso ao consultor). Padrão: Heloísa. */
  marcadaPor?: "heloisa" | "site" | "consultor";
  /** false: nada vai ao cliente (nem convite, nem lembrete). Padrão: avisa. */
  avisarCliente?: boolean;
  /** O cliente pediu ligação em vez de vídeo: o consultor liga. O lembrete
   * automático, que leva o link da sala, não sai. */
  porTelefone?: boolean;
  /** Evento que já existe na agenda do consultor: muda de horário e mantém o link. */
  evento?: { id: string; meetLink: string | null };
};

export type ReuniaoAgendada = {
  reuniaoId: string;
  meetLink: string | null;
  eventId: string;
  rotulo: string; // "terça-feira, 01/07 às 14:00" (BRT)
};

/** Título e descrição do evento, iguais em todo lugar que cria um. */
export function eventoDaReuniao(leadNome: string): { titulo: string; descricao: string } {
  return {
    titulo: `Credios — conversa com ${leadNome.split(/\s+/)[0] ?? leadNome}`,
    descricao: DESCRICAO_REUNIAO,
  };
}

/** Reaproveita o evento que já existe (mesmo link); apagado no Google, cria outro. */
async function eventoNaAgenda(d: DadosAgendamento): Promise<{ eventId: string; meetLink: string | null }> {
  const avisar = d.avisarCliente !== false;
  if (d.evento) {
    try {
      await atualizarHorarioEvento(d.consultorEmail, d.evento.id, d.inicioISO, d.fimISO, { avisar });
      return { eventId: d.evento.id, meetLink: d.evento.meetLink };
    } catch (e) {
      if (!(e instanceof EventoNaoExiste)) throw e;
    }
  }
  return criarEvento({
    ...eventoDaReuniao(d.leadNome),
    subject: d.consultorEmail,
    inicioISO: d.inicioISO,
    fimISO: d.fimISO,
    convidados: avisar && d.clienteEmail ? [d.clienteEmail] : [],
    avisar,
  });
}

/**
 * Cria o evento no Google Calendar do consultor (com Meet), grava a reunião e
 * registra na timeline do lead. Retorna os dados pra a Heloísa confirmar.
 */
export async function agendarReuniao(d: DadosAgendamento): Promise<ReuniaoAgendada> {
  const silenciosa = d.avisarCliente === false;
  const ev = await eventoNaAgenda(d);

  const rot = rotuloReuniao(new Date(d.inicioISO));
  const [r] = await db
    .insert(reunioes)
    .values({
      leadId: d.leadId,
      consultorId: d.consultorId,
      googleEventId: ev.eventId,
      meetLink: ev.meetLink,
      inicio: new Date(d.inicioISO),
      fim: new Date(d.fimISO),
      status: "agendada",
      // Marcada para daqui a pouco: o convite acabou de sair, sem lembrete.
      lembreteEnviado: silenciosa || !!d.porTelefone || marcadaEmCimaDaHora(new Date(), new Date(d.inicioISO)),
    })
    .returning({ id: reunioes.id });

  await db.insert(interacoes).values({
    leadId: d.leadId,
    autorId: null,
    tipo: "reuniao",
    conteudo: `${d.porTelefone ? "📞 Conversa por telefone agendada" : "📅 Reunião por vídeo agendada"} — ${rot}${
      d.porTelefone ? " · o cliente pediu ligação, não vídeo" : ev.meetLink ? ` · ${ev.meetLink}` : ""
    }${
      silenciosa ? " · sem aviso automático ao cliente" : ""
    }`,
    metadata: {
      ...(d.marcadaPor === "consultor" ? {} : { canal: "whatsapp_ia" }),
      reuniaoId: r!.id,
      eventId: ev.eventId,
      consultorId: d.consultorId,
      marcada_por: d.marcadaPor ?? "heloisa",
      ...(d.porTelefone ? { por_telefone: true } : {}),
    } as never,
  });
  await sairAoMarcarReuniao(d.leadId); // piloto de IA; não lança
  // Quem marcou foi o próprio consultor: não precisa ser avisado.
  if (d.marcadaPor !== "consultor") await avisarConsultorReuniao(r!.id); // não lança

  // Reunião marcada = lead quente → busca o score automaticamente (dedup 30d
  // por CPF na lib; sem CPF vira no-op). Best-effort: falha na Direct Data
  // jamais derruba o agendamento.
  await consultarScoreLead(d.leadId, { autorId: null }).catch((e) =>
    console.error("[agendarReuniao] score automático falhou:", e),
  );

  return { reuniaoId: r!.id, meetLink: ev.meetLink, eventId: ev.eventId, rotulo: rot };
}

export type ReuniaoAtiva = {
  reuniaoId: string;
  consultorId: string | null;
  consultorEmail: string | null;
  consultorNome: string | null;
  inicio: Date;
  fim: Date;
  rotulo: string;
};

/** Reunião FUTURA ainda 'agendada' do lead (pra remarcar/cancelar). Null se não houver. */
export async function reuniaoAtivaDoLead(leadId: string): Promise<ReuniaoAtiva | null> {
  const [r] = await db
    .select({
      id: reunioes.id,
      consultorId: reunioes.consultorId,
      inicio: reunioes.inicio,
      fim: reunioes.fim,
      email: usersTable.email,
      nome: usersTable.nome,
    })
    .from(reunioes)
    .leftJoin(usersTable, eq(usersTable.id, reunioes.consultorId))
    .where(and(eq(reunioes.leadId, leadId), eq(reunioes.status, "agendada")))
    .orderBy(desc(reunioes.inicio))
    .limit(1);
  if (!r || r.inicio.getTime() < Date.now()) return null;
  return {
    reuniaoId: r.id,
    consultorId: r.consultorId,
    consultorEmail: r.email,
    consultorNome: r.nome,
    inicio: r.inicio,
    fim: r.fim,
    rotulo: rotuloReuniao(r.inicio),
  };
}

export type ReuniaoRemarcada = { meetLink: string | null; rotulo: string };

/**
 * Move uma reunião agendada pra novo horário: atualiza o evento no Google (PATCH,
 * mantém o Meet), o registro em `reunioes` e a timeline. Retorna o novo rótulo +
 * link pra a Heloísa confirmar.
 */
export async function remarcarReuniao(
  reuniaoId: string,
  inicioISO: string,
  fimISO: string,
): Promise<ReuniaoRemarcada> {
  const [r] = await db
    .select({
      eventId: reunioes.googleEventId,
      consultorId: reunioes.consultorId,
      leadId: reunioes.leadId,
      meetLink: reunioes.meetLink,
    })
    .from(reunioes)
    .where(eq(reunioes.id, reuniaoId))
    .limit(1);
  if (!r) throw new Error("reunião não encontrada");

  const [u] = r.consultorId
    ? await db
        .select({ email: usersTable.email })
        .from(usersTable)
        .where(eq(usersTable.id, r.consultorId))
        .limit(1)
    : [undefined];
  if (r.eventId && u?.email) {
    await atualizarHorarioEvento(u.email, r.eventId, inicioISO, fimISO);
  }

  const rot = rotuloReuniao(new Date(inicioISO));
  await db
    .update(reunioes)
    .set({
      inicio: new Date(inicioISO),
      fim: new Date(fimISO),
      status: "agendada",
      // Horário novo, lembretes novos (o do cliente convida a remarcar, então
      // quase toda remarcação acontece depois de ele já ter saído).
      lembreteEnviado: marcadaEmCimaDaHora(new Date(), new Date(inicioISO)),
      lembreteConsultorEnviado: false,
      updatedAt: new Date(),
    })
    .where(eq(reunioes.id, reuniaoId));

  await db.insert(interacoes).values({
    leadId: r.leadId,
    autorId: null,
    tipo: "reuniao",
    conteudo: `📅 Reunião remarcada — ${rot}${r.meetLink ? ` · ${r.meetLink}` : ""}`,
    metadata: { canal: "whatsapp_ia", reuniaoId, remarcada: true, consultorId: r.consultorId } as never,
  });
  await avisarConsultorReuniao(reuniaoId); // não lança

  return { meetLink: r.meetLink, rotulo: rot };
}

export type ReuniaoTransferida = {
  reuniaoId: string;
  rotulo: string;
  meetLink: string | null;
  futura: boolean;
};

/**
 * Lead reatribuído → as reuniões ainda ABERTAS (status 'agendada') passam pro
 * novo consultor: o card de desfecho cai na Mesa DELE, e as reuniões FUTURAS
 * são movidas pra agenda Google dele (mesmo Meet, convidados notificados).
 * Reunião que já COMEÇOU fica com quem esteve nela: só essa pessoa sabe contar
 * como foi, e é o CRM dela que cobra o registro (as anteriores à regra do
 * registro obrigatório seguem indo junto, como antes).
 * Best-effort no Google: se o move falhar, a transferência no CRM acontece
 * mesmo assim (o desfecho é o que não pode se perder).
 */
export async function transferirReunioesDoLead(
  leadId: string,
  novoConsultor: { id: string; email: string; nome: string },
): Promise<ReuniaoTransferida[]> {
  const abertas = await db
    .select({
      id: reunioes.id,
      consultorId: reunioes.consultorId,
      eventId: reunioes.googleEventId,
      meetLink: reunioes.meetLink,
      inicio: reunioes.inicio,
    })
    .from(reunioes)
    .where(and(eq(reunioes.leadId, leadId), eq(reunioes.status, "agendada")));

  const transferidas: ReuniaoTransferida[] = [];
  for (const r of abertas) {
    if (r.consultorId === novoConsultor.id) continue;
    if (r.consultorId && r.inicio.getTime() <= Date.now() && r.inicio >= INICIO_OBRIGATORIO) continue;

    const [anterior] = r.consultorId
      ? await db
          .select({ email: usersTable.email, nome: usersTable.nome })
          .from(usersTable)
          .where(eq(usersTable.id, r.consultorId))
          .limit(1)
      : [undefined];

    const futura = r.inicio.getTime() > Date.now();
    // Reunião futura → move o evento pra agenda do novo consultor (mesmo Meet).
    if (futura && r.eventId && anterior?.email) {
      await moverEvento(anterior.email, r.eventId, novoConsultor.email).catch((e) =>
        console.error(`[reuniao] mover evento ${r.eventId} falhou (segue só no CRM):`, e),
      );
    }

    await db
      .update(reunioes)
      .set({ consultorId: novoConsultor.id, updatedAt: new Date() })
      .where(eq(reunioes.id, r.id));

    await db.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `Reunião (${rotuloReuniao(r.inicio)}) transferida de ${anterior?.nome ?? "?"} para ${novoConsultor.nome} junto com o lead.`,
      metadata: {
        reuniaoId: r.id,
        transferencia: true,
        de: r.consultorId,
        para: novoConsultor.id,
      } as never,
    });

    transferidas.push({
      reuniaoId: r.id,
      rotulo: rotuloReuniao(r.inicio),
      meetLink: r.meetLink,
      futura,
    });
  }
  return transferidas;
}

/** Cancela uma reunião agendada (remove do Google + marca status). */
export async function cancelarReuniao(reuniaoId: string): Promise<void> {
  const [r] = await db
    .select({
      eventId: reunioes.googleEventId,
      consultorId: reunioes.consultorId,
    })
    .from(reunioes)
    .where(eq(reunioes.id, reuniaoId))
    .limit(1);
  if (!r) return;
  // precisa do e-mail do consultor pra cancelar no Google — busca em users
  const [u] = r.consultorId
    ? await db
        .select({ email: usersTable.email })
        .from(usersTable)
        .where(eq(usersTable.id, r.consultorId))
        .limit(1)
    : [undefined];
  if (r.eventId && u?.email) {
    await deletarEvento(u.email, r.eventId).catch(() => {});
  }
  await db
    .update(reunioes)
    .set({ status: "cancelada", updatedAt: new Date() })
    .where(eq(reunioes.id, reuniaoId));
}

/**
 * Só para reuniões ANTIGAS (antes de INICIO_OBRIGATORIO): as passadas ainda
 * 'agendada' viram REALIZADA quando o lead muda de status depois do horário.
 * Daí em diante o consultor registra o que aconteceu — esta suposição respondia
 * por 13 das 20 "realizadas" em 90 dias (dez/2026). Chamado pelo endpoint de
 * status, exceto perdido/desqualificado.
 */
export async function concluirReunioesImplicitas(leadId: string): Promise<number> {
  const passadas = await db
    .select({ id: reunioes.id, inicio: reunioes.inicio })
    .from(reunioes)
    .where(
      and(
        eq(reunioes.leadId, leadId),
        eq(reunioes.status, "agendada"),
        lt(reunioes.inicio, INICIO_OBRIGATORIO),
        lt(reunioes.inicio, new Date()),
      ),
    );
  for (const r of passadas) {
    await db
      .update(reunioes)
      .set({ status: "realizada", updatedAt: new Date() })
      .where(eq(reunioes.id, r.id));
    await db.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `Reunião de ${rotuloReuniao(r.inicio)} considerada realizada — o lead avançou de status após o horário.`,
      metadata: { reuniaoId: r.id, desfecho: "realizada", implicito: true } as never,
    });
  }
  return passadas.length;
}
