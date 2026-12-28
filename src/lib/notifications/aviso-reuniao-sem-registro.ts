import "server-only";

// Reunião que terminou e ninguém registrou (owner, 25/12/2026): quando o CRM do
// consultor entra em pausa, os outros admins recebem um e-mail, um por reunião.
// O consultor não recebe mensagem: ele vê a cobrança no CRM (owner, 28/12/2026).
// Varredura do cron de SLA (5 em 5 min).

import { and, asc, eq, gte, lte, ne, notInArray, sql } from "drizzle-orm";
import { Resend } from "resend";

import { interacoes, leads, reunioes, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { dentroHorarioComercial } from "@/lib/horario-comercial";
import { INICIO_OBRIGATORIO, nivelDaPendencia, quandoFalado, travaLigada } from "@/lib/reunioes/desfecho";
import { SYSTEM_TERMINAL_KEYS } from "@/lib/status/canonical";

import { appUrl, escape, renderEmailLayout } from "./email-layout";

const TIPO = "aviso_reuniao_sem_registro";

async function enviarEmail(para: string[], assunto: string, titulo: string, texto: string, leadId: string) {
  const chave = process.env.RESEND_API_KEY;
  if (!chave || para.length === 0) return false;
  try {
    const { error } = await new Resend(chave).emails.send({
      from: process.env.EMAIL_FROM ?? "crm@credios.com.br",
      to: para,
      replyTo: process.env.EMAIL_REPLY_TO,
      subject: assunto,
      html: renderEmailLayout({
        preheader: texto,
        eyebrow: "Reunião sem registro",
        title: titulo,
        contentHtml: `<p>${escape(texto)}</p>`,
        ctas: [{ href: appUrl(`/leads/${leadId}`), label: "Abrir no CRM" }],
      }),
    });
    if (error) console.error("[reuniao-sem-registro] e-mail recusado:", error);
    return !error;
  } catch (e) {
    console.error("[reuniao-sem-registro] e-mail falhou:", e);
    return false;
  }
}

/** Um registro na ficha por aviso: é o que impede de mandar duas vezes. */
async function jaAvisouGestao(leadId: string, reuniaoId: string): Promise<boolean> {
  const r = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = ${TIPO}`,
        sql`${interacoes.metadata} ->> 'reuniaoId' = ${reuniaoId}`,
        sql`${interacoes.metadata} ->> 'aviso' = 'gestao'`,
      ),
    )
    .limit(1);
  return r.length > 0;
}

export async function varrerReunioesSemRegistro(agora: Date = new Date()): Promise<number> {
  // Aviso é cobrança de trabalho: nunca à noite, no fim de semana ou no recesso.
  if (!travaLigada() || !dentroHorarioComercial(agora)) return 0;
  const linhas = await db
    .select({
      reuniaoId: reunioes.id,
      inicio: reunioes.inicio,
      fim: reunioes.fim,
      leadId: leads.id,
      leadNome: leads.nome,
      consultorId: users.id,
      consultorNome: users.nome,
    })
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
    .innerJoin(users, and(eq(users.id, reunioes.consultorId), eq(users.ativo, true)))
    .where(
      and(
        eq(reunioes.status, "agendada"),
        gte(reunioes.inicio, INICIO_OBRIGATORIO),
        lte(reunioes.fim, agora),
        eq(leads.produto, "CGI"),
        notInArray(leads.status, [...SYSTEM_TERMINAL_KEYS]),
      ),
    )
    .orderBy(asc(reunioes.fim))
    .limit(30);

  let enviados = 0;
  for (const r of linhas) {
    if (nivelDaPendencia(r.fim, agora) !== "travado") continue;
    if (await jaAvisouGestao(r.leadId, r.reuniaoId)) continue;
    const gestao = await db
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.perfil, "admin"), eq(users.ativo, true), ne(users.id, r.consultorId)));
    // A reunião é do único admin: não há a quem avisar.
    if (gestao.length === 0) continue;
    const quando = quandoFalado(r.inicio, agora);
    const primeiro = r.consultorNome.trim().split(/\s+/)[0] ?? r.consultorNome;
    const saiu = await enviarEmail(
      gestao.map((g) => g.email),
      `Reunião sem registro: ${r.leadNome}`,
      "Reunião sem registro há mais de 4 horas de expediente",
      `A reunião de ${r.consultorNome} com ${r.leadNome}, ${quando}, ainda não foi registrada. O CRM de ${primeiro} fica em pausa até o registro.`,
      r.leadId,
    );
    if (!saiu) continue;
    enviados++;
    await db.insert(interacoes).values({
      leadId: r.leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `A gestão foi avisada: reunião de ${quando} sem registro.`,
      metadata: { kind: TIPO, reuniaoId: r.reuniaoId, aviso: "gestao", automatico: true } as never,
    });
  }
  return enviados;
}
