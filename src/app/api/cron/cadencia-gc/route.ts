import { and, asc, eq, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import {
  interacoes,
  leads as leadsTable,
  promessasContato,
  reunioes,
  users as usersTable,
} from "../../../../../db/schema";
import { logAction } from "@/lib/audit";
import {
  DIAS_IGNORADO,
  DIAS_SEM_CONTATO_PARA_ENCERRAR,
  ENCERRA_A_PARTIR_DE,
  etapasComDecisao,
  podeEncerrarSozinho,
} from "@/lib/cadencia/coletor";
import { listCadencias } from "@/lib/cadencia/config";
import { encerrarCadencia } from "@/lib/cadencia/engine";
import { motivoPerdidoPadrao } from "@/lib/cadencia/tipos";
import { db } from "@/lib/db";
import { onLeadStageChange } from "@/lib/google-ads/dispatcher";
import { sendAutoPerdidoEmail } from "@/lib/notifications/email";
import { notifyPartnerPortal } from "@/lib/notifications/portal-webhook";
import { leadsComReuniaoSemRegistro } from "@/lib/reunioes/pendentes";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { clientesSemResposta } from "@/lib/whatsapp/inbox/consultas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Encerramento automático (diário): quem ficou na tarefa "decidir" por 7 dias
// sem ninguém decidir vira PERDIDO, com e-mail na hora para o consultor
// (reversível a 1 clique). Só vale para quem está mesmo parado: contato recente,
// reunião marcada, reunião sem registro, promessa em aberto ou cliente esperando
// resposta tiram o lead da lista. As regras moram em lib/cadencia/coletor.ts.
//
// Até ENCERRA_A_PARTIR_DE ele não encerra ninguém: registra na Auditoria quem
// encerraria, para o admin conferir a primeira rodada.

/** Quantos lê e quantos encerra por dia. */
const LEITURA = 200;
const LOTE = 25;
/** Cliente que escreveu e nunca teve resposta não é encerrado sozinho, mesmo semanas depois. */
const JANELA_ESPERA_MS = 90 * 24 * 60 * 60 * 1000;

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (process.env.NODE_ENV === "production") {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
  }

  const agora = new Date();
  const etapas = etapasComDecisao(await listCadencias());
  if (etapas.length === 0) return NextResponse.json({ ok: true, candidatos: 0, encerrados: 0 });

  const candidatos = await db
    .select()
    .from(leadsTable)
    .where(
      and(
        sql`(${leadsTable.status}, ${leadsTable.produto}, ${leadsTable.cadenciaPasso}) IN (${sql.join(
          etapas.map((e) => sql`(${e.status}, ${e.produto}, ${e.passo}::int)`),
          sql`, `,
        )})`,
        // Sem responsável, ninguém foi chamado a decidir.
        isNotNull(leadsTable.consultorId),
        lt(leadsTable.cadenciaProximaEm, sql`now() - interval '${sql.raw(String(DIAS_IGNORADO))} days'`),
        sql`(${leadsTable.ultimoContato} is null or ${leadsTable.ultimoContato} < now() - interval '${sql.raw(String(DIAS_SEM_CONTATO_PARA_ENCERRAR))} days')`,
      ),
    )
    .orderBy(asc(leadsTable.cadenciaProximaEm))
    .limit(LEITURA);
  if (candidatos.length === 0) return NextResponse.json({ ok: true, candidatos: 0, encerrados: 0 });

  const ids = candidatos.map((l) => l.id);
  const consultores = Array.from(new Set(candidatos.flatMap((l) => l.consultorId ?? [])));
  const [semRegistro, futuras, promessas, ...esperas] = await Promise.all([
    leadsComReuniaoSemRegistro(ids),
    db
      .select({ leadId: reunioes.leadId })
      .from(reunioes)
      .where(
        and(
          inArray(reunioes.leadId, ids),
          eq(reunioes.status, "agendada"),
          sql`${reunioes.inicio} > now()`,
        ),
      ),
    db
      .select({ leadId: promessasContato.leadId })
      .from(promessasContato)
      .where(and(inArray(promessasContato.leadId, ids), eq(promessasContato.status, "aberta"))),
    // Falhou a consulta, falha a rodada: sem saber quem espera, não encerra ninguém.
    ...consultores.map((consultorId) =>
      clientesSemResposta({ consultorId }, { janelaMs: JANELA_ESPERA_MS, estrito: true }),
    ),
  ]);
  const comReuniao = new Set(futuras.map((r) => r.leadId));
  const esperando = new Set([
    ...promessas.map((p) => p.leadId),
    ...esperas.flatMap((m) => Array.from(m.keys())),
  ]);
  const parados = candidatos.filter((l) =>
    podeEncerrarSozinho(
      {
        cadenciaProximaEm: l.cadenciaProximaEm,
        ultimoContato: l.ultimoContato,
        reuniaoFutura: comReuniao.has(l.id),
        reuniaoSemRegistro: semRegistro.has(l.id),
        esperandoResposta: esperando.has(l.id),
      },
      agora,
    ),
  );

  if (agora < ENCERRA_A_PARTIR_DE) {
    if (parados.length > 0) {
      await logAction(null, null, "cadencia_encerraria", "lead", null, {
        quantidade: parados.length,
        leads: parados.map((l) => l.id),
        encerraAPartirDe: ENCERRA_A_PARTIR_DE.toISOString(),
      });
    }
    console.log(`[cron cadencia-gc] ensaio: encerraria=${parados.length}`);
    return NextResponse.json({ ok: true, ensaio: true, candidatos: candidatos.length, encerraria: parados.length });
  }

  let encerrados = 0;
  for (const lead of parados.slice(0, LOTE)) {
    const diasIgnorado = lead.cadenciaProximaEm
      ? Math.round((Date.now() - lead.cadenciaProximaEm.getTime()) / 86_400_000)
      : DIAS_IGNORADO;

    const motivo = motivoPerdidoPadrao(lead.status);
    const [updated] = await db
      .update(leadsTable)
      .set({
        status: "perdido",
        motivoDesqualificacao: motivo,
        bancoAprovador: null,
        valorLiberadoCentavos: null,
        comissaoCentavos: null,
        dataFechamento: null,
      })
      // Alguém decidiu enquanto o cron rodava: fica como a pessoa deixou.
      .where(
        and(
          eq(leadsTable.id, lead.id),
          eq(leadsTable.status, lead.status),
          eq(leadsTable.cadenciaPasso, lead.cadenciaPasso!),
          eq(leadsTable.consultorId, lead.consultorId!),
          // Manter, adiar ou registrar contato só muda a data.
          lt(leadsTable.cadenciaProximaEm, sql`now() - interval '${sql.raw(String(DIAS_IGNORADO))} days'`),
        ),
      )
      .returning();
    if (!updated) continue;
    await db.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "mudanca_status",
      conteudo: `Status alterado de ${lead.status} para perdido (automático: a tarefa “decidir” ficou ${diasIgnorado} dias sem resposta)`,
      metadata: {
        de: lead.status,
        para: "perdido",
        motivo,
        auto_perdido: true,
      } as never,
    });
    await encerrarCadencia(lead.id);
    await resolveSlaAlertsForLead(lead.id);
    encerrados++;

    await notifyPartnerPortal(updated, "perdido").catch(() => {});
    await onLeadStageChange(updated, "perdido").catch(() => {});

    // E-mail IMEDIATO pro consultor (pedido do owner — cobre falha humana).
    if (lead.consultorId) {
      const [c] = await db
        .select({ email: usersTable.email, nome: usersTable.nome })
        .from(usersTable)
        .where(eq(usersTable.id, lead.consultorId))
        .limit(1);
      if (c?.email) {
        await sendAutoPerdidoEmail({
          to: c.email,
          consultorNome: c.nome,
          lead: updated,
          diasIgnorado,
        }).catch((e) => console.error("[cadencia-gc] email falhou:", e));
      }
    }
  }

  console.log(`[cron cadencia-gc] candidatos=${candidatos.length} encerrados=${encerrados}`);
  return NextResponse.json({ ok: true, candidatos: candidatos.length, encerrados });
}
