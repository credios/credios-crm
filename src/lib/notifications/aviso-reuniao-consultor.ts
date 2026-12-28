// Aviso por WhatsApp ao consultor quando o CLIENTE marca ou remarca reunião,
// pela Heloísa ou pelo site (owner, 29/11/2026), ou quando outra pessoa da equipe
// muda o horário (28/12/2026). Uma vez por reunião, horário e
// consultor. Sai na hora; a varredura do cron de SLA (5 em 5 min) cobre falha
// de envio e reunião que mudou de consultor junto com o lead.

import { and, desc, eq, sql } from "drizzle-orm";

import { interacoes, leads, reunioes, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { formatPhoneBr } from "@/lib/formatters/phone";
import { enviarTemplateWhatsApp } from "@/lib/whatsapp/meta";

import { situacaoDaReuniao, variaveisDaReuniao } from "./aviso-lead-texto";

const MODELO = "aviso_reuniao_consultor";
export const TIPO_AVISO_REUNIAO = "aviso_reuniao_whatsapp";
/** Reuniões marcadas antes disso não geram aviso. */
const INICIO = "2026-11-29T14:40:00-03:00";

export async function avisarConsultorReuniao(reuniaoId: string): Promise<boolean> {
  try {
    const [r] = await db.select().from(reunioes).where(eq(reunioes.id, reuniaoId)).limit(1);
    if (!r || r.status !== "agendada" || !r.consultorId) return false;
    if (r.inicio.getTime() < Date.now()) return false;

    const [consultor] = await db
      .select({ id: users.id, nome: users.nome, whatsapp: users.whatsapp })
      .from(users)
      .where(and(eq(users.id, r.consultorId), eq(users.ativo, true)))
      .limit(1);
    const fone = consultor?.whatsapp?.replace(/\D/g, "");
    if (!consultor || !fone) return false;

    const inicio = r.inicio.toISOString();
    const [ja] = await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, r.leadId),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = ${TIPO_AVISO_REUNIAO}`,
          sql`${interacoes.metadata} ->> 'reuniaoId' = ${r.id}`,
          sql`${interacoes.metadata} ->> 'consultor_id' = ${consultor.id}`,
          sql`${interacoes.metadata} ->> 'inicio' = ${inicio}`,
        ),
      )
      .limit(1);
    if (ja) return false;

    const [lead] = await db.select().from(leads).where(eq(leads.id, r.leadId)).limit(1);
    if (!lead) return false;

    const [marcacao] = await db
      .select({ metadata: interacoes.metadata })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, r.leadId),
          eq(interacoes.tipo, "reuniao"),
          sql`${interacoes.metadata} ->> 'reuniaoId' = ${r.id}`,
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(1);
    const meta = (marcacao?.metadata ?? {}) as {
      remarcada?: boolean;
      marcada_por?: string;
      por_telefone?: boolean;
      consultorId?: string | null;
    };
    // O próprio consultor marcou ou mudou o horário: já sabe. (A reunião que
    // depois passou para outra pessoa avisa quem recebeu.)
    if (meta.marcada_por === "consultor" && meta.consultorId === consultor.id) return false;

    const env = await enviarTemplateWhatsApp(
      fone,
      MODELO,
      "pt_BR",
      variaveisDaReuniao({
        consultorNome: consultor.nome,
        situacao: situacaoDaReuniao(meta.remarcada === true, meta.marcada_por ?? null),
        leadNome: lead.nome,
        perfil: lead.perfilLead,
        produto: lead.produto,
        inicio: r.inicio,
        telefone: lead.whatsapp ? formatPhoneBr(lead.whatsapp) : "não informado",
        valorCreditoCentavos: lead.valorCreditoCentavos,
        valorImovelCentavos: lead.valorImovelCentavos,
        tipoImovel: lead.tipoImovel,
        cidade: lead.cidade,
        estado: lead.estado,
        meetLink: r.meetLink,
        porTelefone: meta.por_telefone === true,
      }),
      { botaoUrlSufixo: lead.id },
    );
    // Falhou (ex.: modelo ainda em análise): não registra, a varredura tenta de novo.
    if (!env.ok) return false;

    await db.insert(interacoes).values({
      leadId: r.leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `Aviso de reunião enviado por WhatsApp para ${consultor.nome.split(/\s+/)[0]}.`,
      metadata: {
        kind: TIPO_AVISO_REUNIAO,
        reuniaoId: r.id,
        consultor_id: consultor.id,
        inicio,
        wamid: env.id ?? null,
      } as never,
    });
    return true;
  } catch (e) {
    console.error("[aviso-reuniao] falhou:", e);
    return false;
  }
}

/** Reuniões futuras marcadas a partir de INICIO que ainda não geraram aviso. */
export async function varrerAvisosDeReuniao(): Promise<number> {
  const linhas = await db.execute<{ id: string }>(sql`
    select r.id
    from reunioes r
    join users u on u.id = r.consultor_id and u.ativo and coalesce(u.whatsapp, '') <> ''
    where r.status = 'agendada'
      and r.inicio > now()
      and exists (
        -- vale a ÚLTIMA marcação: o cliente marcou, mas quem mudou o horário
        -- depois pode ter sido o próprio consultor
        select 1 from (
          select m.metadata, m.criado_em from interacoes m
          where m.lead_id = r.lead_id and m.tipo = 'reuniao'
            and m.metadata ->> 'reuniaoId' = r.id::text
          order by m.criado_em desc
          limit 1
        ) ultima
        where ultima.criado_em >= ${INICIO}::timestamptz
          and not (
            coalesce(ultima.metadata ->> 'marcada_por', '') = 'consultor'
            and coalesce(ultima.metadata ->> 'consultorId', '') = r.consultor_id::text
          )
      )
      and not exists (
        select 1 from interacoes a
        where a.lead_id = r.lead_id
          and a.metadata ->> 'kind' = ${TIPO_AVISO_REUNIAO}
          and a.metadata ->> 'reuniaoId' = r.id::text
          and a.metadata ->> 'consultor_id' = r.consultor_id::text
          and (a.metadata ->> 'inicio')::timestamptz = r.inicio
      )
    order by r.inicio
    limit 10`);
  let enviados = 0;
  for (const l of linhas) {
    if (await avisarConsultorReuniao(l.id)) enviados++;
  }
  return enviados;
}
