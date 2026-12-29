// Aviso por WhatsApp ao consultor quando um lead A1/A2 fica com ele (owner,
// 29/11/2026). Uma vez por lead e por consultor, pela varredura do cron de SLA
// (a cada 5 min).
//
// Um aviso por cliente novo (owner, 28/12/2026): espera o cliente marcar a
// reunião na tela final do site. Marcou, o consultor recebe só o aviso da
// reunião, que já traz o resumo do cliente; não marcou, recebe este.

import { and, eq, sql } from "drizzle-orm";

import { interacoes, leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { ehPerfilA, sqlEhPerfilA } from "@/lib/leads/perfil";
import { noPiloto, ofereceAtendimentoIa } from "@/lib/piloto/ia";
import { ESPERA_CLIENTE_CHAMAR_MIN } from "@/lib/piloto/regras";
import { sqlNoPiloto } from "@/lib/piloto/sql";
import { TIPO_AVISO_LEAD } from "@/lib/sla/prazo";
import { enviarTemplateWhatsApp } from "@/lib/whatsapp/meta";

import { variaveisDoAviso } from "./aviso-lead-texto";
import { TIPO_AVISO_REUNIAO } from "./aviso-reuniao-consultor";

const MODELO = "aviso_lead_consultor";
const ENCERRADOS = new Set(["fechado", "perdido", "desqualificado", "sem_resposta"]);
/** Nada atribuído antes disso gera aviso (evita disparar para a base antiga). */
const INICIO = "2026-11-29T15:00:00-03:00";

/**
 * Quanto esperar a reunião antes de avisar. Em dezembro/2026, as 24 reuniões
 * marcadas pelo site saíram em até 4,2 minutos do cadastro.
 */
const ESPERA_MARCAR_MIN = 5;

/**
 * O cliente ainda pode estar na tela final? A que oferece a Heloísa (piloto de
 * atendimento por IA) dá mais tempo, e quem a escolheu não gera este aviso: o
 * consultor recebe o e-mail da escolha.
 */
async function aindaEspera(lead: typeof leads.$inferSelect): Promise<boolean> {
  const comHeloisa = ofereceAtendimentoIa(lead);
  if (comHeloisa && (await noPiloto(lead))) return true;
  const desde = lead.agendaOferecidaEm ?? lead.createdAt;
  const espera = comHeloisa ? ESPERA_CLIENTE_CHAMAR_MIN : ESPERA_MARCAR_MIN;
  return Date.now() - desde.getTime() < espera * 60_000;
}

async function avisarConsultorLeadA(leadId: string): Promise<boolean> {
  try {
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead || !lead.consultorId || !ehPerfilA(lead.perfilLead)) return false;
    if (ENCERRADOS.has(lead.status) || lead.origem === "Teste Interno") return false;
    if (await aindaEspera(lead)) return false;

    const [consultor] = await db
      .select({ id: users.id, nome: users.nome, whatsapp: users.whatsapp })
      .from(users)
      .where(and(eq(users.id, lead.consultorId), eq(users.ativo, true)))
      .limit(1);
    const fone = consultor?.whatsapp?.replace(/\D/g, "");
    if (!consultor || !fone) return false;

    const [ja] = await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, leadId),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = ${TIPO_AVISO_LEAD}`,
          sql`${interacoes.metadata} ->> 'consultor_id' = ${consultor.id}`,
        ),
      )
      .limit(1);
    if (ja) return false;

    const env = await enviarTemplateWhatsApp(
      fone,
      MODELO,
      "pt_BR",
      variaveisDoAviso({
        consultorNome: consultor.nome,
        perfil: lead.perfilLead,
        leadNome: lead.nome,
        valorCreditoCentavos: lead.valorCreditoCentavos,
        valorImovelCentavos: lead.valorImovelCentavos,
      }),
      { botaoUrlSufixo: lead.id },
    );
    // Falhou (ex.: modelo ainda em análise): não registra, a varredura tenta de novo.
    if (!env.ok) return false;

    await db.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `Aviso de lead ${lead.perfilLead} enviado por WhatsApp para ${consultor.nome.split(/\s+/)[0]}.`,
      metadata: { kind: TIPO_AVISO_LEAD, consultor_id: consultor.id, wamid: env.id ?? null } as never,
    });
    return true;
  } catch (e) {
    console.error("[aviso-consultor] falhou:", e);
    return false;
  }
}

/**
 * Leads A1/A2 das últimas 24h (atribuição ou tela final do site) cujo consultor
 * ainda não sabe deles. Reunião marcada com ele, ou aviso de reunião já enviado,
 * vale como aviso do cliente.
 */
export async function varrerAvisosDeLeadA(): Promise<number> {
  const linhas = await db.execute<{ id: string }>(sql`
    select l.id
    from leads l
    join users u on u.id = l.consultor_id and u.ativo and coalesce(u.whatsapp, '') <> ''
    where ${sql.raw(sqlEhPerfilA("l.perfil_lead"))}
      and l.status not in ('fechado', 'perdido', 'desqualificado', 'sem_resposta')
      and greatest(l.atribuido_em, l.agenda_oferecida_em) >= greatest(${INICIO}::timestamptz, now() - interval '24 hours')
      and not exists (
        select 1 from interacoes i
        where i.lead_id = l.id
          and i.metadata ->> 'kind' in (${TIPO_AVISO_LEAD}, ${TIPO_AVISO_REUNIAO})
          and i.metadata ->> 'consultor_id' = l.consultor_id::text
      )
      and not exists (
        select 1 from reunioes r
        where r.lead_id = l.id
          and r.consultor_id = l.consultor_id
          and r.status = 'agendada'
          and r.inicio > now()
      )
      and not ${sql.raw(sqlNoPiloto("l.id"))}
    order by l.atribuido_em
    limit 10`);
  let enviados = 0;
  for (const l of linhas) {
    if (await avisarConsultorLeadA(l.id)) enviados++;
  }
  return enviados;
}

/** O número é de alguém da equipe? (respostas ao aviso não são de cliente) */
export async function ehNumeroDaEquipe(phone: string): Promise<boolean> {
  const fim = phone.replace(/\D/g, "").slice(-8);
  if (fim.length < 8) return false;
  const [u] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`regexp_replace(coalesce(${users.whatsapp}, ''), '\\D', '', 'g') like ${"%" + fim}`)
    .limit(1);
  return !!u;
}
