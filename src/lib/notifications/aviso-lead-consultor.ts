// Aviso por WhatsApp ao consultor quando um lead A1/A2 fica com ele (owner,
// 29/11/2026). Uma vez por lead e por consultor. Sai na hora pelo webhook do
// site; reatribuição, cadastro manual e indicação são pegos pela varredura do
// cron de SLA (a cada 5 min).

import { and, eq, sql } from "drizzle-orm";

import { interacoes, leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { ehPerfilA } from "@/lib/leads/perfil";
import { noPiloto, ofereceAtendimentoIa } from "@/lib/piloto/ia";
import { ESPERA_CLIENTE_CHAMAR_MIN } from "@/lib/piloto/regras";
import { sqlNoPiloto } from "@/lib/piloto/sql";
import { enviarTemplateWhatsApp } from "@/lib/whatsapp/meta";

import { variaveisDoAviso } from "./aviso-lead-texto";

const MODELO = "aviso_lead_consultor";
const TIPO = "aviso_consultor_whatsapp";
const ENCERRADOS = new Set(["fechado", "perdido", "desqualificado", "sem_resposta"]);
/** Nada atribuído antes disso gera aviso (evita disparar para a base antiga). */
const INICIO = "2026-11-29T15:00:00-03:00";

/**
 * Piloto de atendimento por IA: a tela final pergunta com quem ele quer seguir.
 * Avisar antes da resposta fazia o consultor ligar para quem escolheu a Heloísa.
 * Quem escolheu não gera este aviso (o consultor recebe o e-mail da escolha);
 * os outros geram depois de 10 minutos, pela varredura.
 */
async function esperaEscolha(lead: typeof leads.$inferSelect, naHora: boolean): Promise<boolean> {
  if (!ofereceAtendimentoIa(lead)) return false;
  if (naHora || (await noPiloto(lead))) return true;
  const desde = lead.agendaOferecidaEm ?? lead.createdAt;
  return Date.now() - desde.getTime() < ESPERA_CLIENTE_CHAMAR_MIN * 60_000;
}

/** `naHora` = chamado pelo webhook, assim que o cadastro chega. */
export async function avisarConsultorLeadA(leadId: string, naHora = false): Promise<boolean> {
  try {
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead || !lead.consultorId || !ehPerfilA(lead.perfilLead)) return false;
    if (ENCERRADOS.has(lead.status) || lead.origem === "Teste Interno") return false;
    if (await esperaEscolha(lead, naHora)) return false;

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
          sql`${interacoes.metadata} ->> 'kind' = ${TIPO}`,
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
      metadata: { kind: TIPO, consultor_id: consultor.id, wamid: env.id ?? null } as never,
    });
    return true;
  } catch (e) {
    console.error("[aviso-consultor] falhou:", e);
    return false;
  }
}

/** Pega o que o webhook não cobriu (ou falhou) nas últimas 24h. */
export async function varrerAvisosDeLeadA(): Promise<number> {
  const linhas = await db.execute<{ id: string }>(sql`
    select l.id
    from leads l
    join users u on u.id = l.consultor_id and u.ativo and coalesce(u.whatsapp, '') <> ''
    where l.perfil_lead in ('A1', 'A2')
      and l.status not in ('fechado', 'perdido', 'desqualificado', 'sem_resposta')
      and l.atribuido_em >= greatest(${INICIO}::timestamptz, now() - interval '24 hours')
      and not exists (
        select 1 from interacoes i
        where i.lead_id = l.id
          and i.metadata ->> 'kind' = ${TIPO}
          and i.metadata ->> 'consultor_id' = l.consultor_id::text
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
