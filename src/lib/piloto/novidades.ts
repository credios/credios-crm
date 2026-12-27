import "server-only";

import { and, eq, ne, sql } from "drizzle-orm";

import { interacoes, leadBancos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { dentroHorarioComercial } from "@/lib/horario-comercial";
import { quemFala } from "@/lib/leads/numero-consultor";
import { novidadesDosBancos } from "@/lib/piloto/andamento";
import { gravarEnvio, linkDoCliente, primeiroNome } from "@/lib/piloto/conferencia";
import { noPiloto } from "@/lib/piloto/ia";
import { fraseNovidade, MODELO_ANDAMENTO, textoAndamento } from "@/lib/piloto/mensagens";
import { comArtigo } from "@/lib/promessas/texto";
import { consultorDoLead } from "@/lib/sdr/fluxo";
import { isSystemTerminal } from "@/lib/status/canonical";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { condicaoHumanoNoLead } from "@/lib/whatsapp/handoff";
import { janela24hAberta } from "@/lib/whatsapp/janela";
import { enviarTemplateWhatsApp, enviarTextoWhatsApp } from "@/lib/whatsapp/meta";

type Lead = typeof leads.$inferSelect;

/** Junta os bancos marcados em sequência e dá tempo de corrigir um engano. */
const ESPERA_MS = 10 * 60_000;

/** O consultor já conversou com o cliente? Mudar a etapa não é conversa. */
async function consultorConversou(leadId: string): Promise<boolean> {
  const [r] = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(and(condicaoHumanoNoLead(leadId), ne(interacoes.tipo, "mudanca_status")))
    .limit(1);
  return !!r;
}

/**
 * O pedido foi enviado a um banco, ou chegou uma proposta: a Heloísa conta ao
 * cliente, como prometeu quando os documentos ficaram completos. Se o consultor
 * já está conversando com ele, a notícia é do consultor. Devolve true se enviou.
 */
export async function avisarNovidades(lead: Lead): Promise<boolean> {
  if (!lead.whatsapp || isSystemTerminal(lead.status) || !dentroHorarioComercial()) return false;
  const bancos = await db.select().from(leadBancos).where(eq(leadBancos.leadId, lead.id));
  if (!bancos.length || bancos.some((b) => Date.now() - b.atualizadoEm.getTime() < ESPERA_MS)) return false;

  const ditos = await jaDitos(lead.id);
  const novas = novidadesDosBancos(bancos, ditos);
  if (!novas.length) return false;
  if (!(await noPiloto(lead)) || (await contatoBloqueado(lead.whatsapp)) || (await consultorConversou(lead.id))) {
    return false;
  }

  const chaves = novas.map((n) => `${n.banco}:${n.fato}`);
  const reservou = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`piloto-andamento:${lead.id}`}))`);
    const agora = await jaDitos(lead.id, tx);
    if (chaves.some((c) => agora.has(c))) return false;
    await tx.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "evento_sistema",
      conteudo: `A Heloísa avisou o cliente: ${novas.map((n) => `${n.banco} (${n.fato === "proposta" ? "proposta" : "enviado"})`).join(", ")}.`,
      metadata: { kind: "piloto_andamento", novidades: chaves, automatico: true } as never,
    });
    return true;
  });
  if (!reservou) return false;

  const consultor = lead.consultorId ? await consultorDoLead(lead.consultorId) : null;
  const vars = {
    nome: primeiroNome(lead) || "tudo bem",
    novidade: fraseNovidade(novas, consultor ? comArtigo(quemFala(consultor)) : null),
  };
  const link = await linkDoCliente(lead.id);
  const fone = lead.whatsapp.replace(/\D/g, "");
  const livre = (await janela24hAberta(lead.id)) && link.url.startsWith("http");
  const corpo = livre ? `${textoAndamento(vars)}\n\n${link.url}` : textoAndamento(vars);
  const env = livre
    ? await enviarTextoWhatsApp(fone, corpo)
    : await enviarTemplateWhatsApp(fone, MODELO_ANDAMENTO, "pt_BR", [vars.nome, vars.novidade], {
        botaoUrlSufixo: link.token,
      });
  await gravarEnvio(lead.id, corpo, env, { piloto_andamento: true });
  return env.ok;
}

async function jaDitos(leadId: string, exec: Pick<typeof db, "select"> = db): Promise<Set<string>> {
  const rows = await exec
    .select({ metadata: interacoes.metadata })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'piloto_andamento'`,
      ),
    );
  return new Set(rows.flatMap((r) => (r.metadata as { novidades?: string[] } | null)?.novidades ?? []));
}
