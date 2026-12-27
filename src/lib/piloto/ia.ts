import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  MOTIVO_SAIDA_ROTULO,
  VALIDADE_ESCOLHA_DIAS,
  veioDaVarianteIa,
  type MotivoSaida,
} from "@/lib/piloto/regras";
import { aceitaContatoAutomatizado } from "@/lib/produtos";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { chaveTelefone } from "@/lib/whatsapp/bloqueio";
import { chaveLigadaPara } from "@/lib/whatsapp/chaves";

// Quem está no piloto de atendimento por IA. O estado mora na timeline, sem
// tabela nova: `piloto_ia` = escolheu a Heloísa; `piloto_ia_saiu` = voltou para
// o caminho de sempre. Vale o evento mais recente do TELEFONE (o cliente pode
// ter dois cadastros no mesmo número).

type LeadDoPiloto = {
  id: string;
  whatsapp: string | null;
  produto: string | null;
  parceiroId: string | null;
  parceiroPortalId: string | null;
  source: string | null;
};

/** PILOTO_IA=on liga para todos; lista de telefones liga só para eles (teste). */
export function pilotoLigado(telefone: string | null | undefined): boolean {
  return chaveLigadaPara(process.env.PILOTO_IA, telefone ?? "");
}

/** A tela final da simulação deste lead pode oferecer o atendimento pela Heloísa? */
export function ofereceAtendimentoIa(lead: LeadDoPiloto & { rawPayload: unknown }): boolean {
  return veioDaVarianteIa(lead.rawPayload) && pilotoLigado(lead.whatsapp) && aceitaContatoAutomatizado(lead);
}

const KINDS = ["piloto_ia", "piloto_ia_saiu"];

/** Desde quando o cliente está no piloto; null = não está (ou a chave está desligada). */
export async function noPilotoDesde(lead: LeadDoPiloto): Promise<Date | null> {
  if (!pilotoLigado(lead.whatsapp) || !aceitaContatoAutomatizado(lead)) return null;
  const chave = chaveTelefone(lead.whatsapp);
  if (!chave) return null;
  const [ultimo] = await db
    .select({ kind: sql<string>`${interacoes.metadata} ->> 'kind'`, em: interacoes.criadoEm })
    .from(interacoes)
    .innerJoin(leads, eq(leads.id, interacoes.leadId))
    .where(
      and(
        sql`public.wa_chave(${leads.whatsapp}) = ${chave}`,
        eq(interacoes.tipo, "evento_sistema"),
        inArray(sql`${interacoes.metadata} ->> 'kind'`, KINDS),
        gte(interacoes.criadoEm, new Date(Date.now() - VALIDADE_ESCOLHA_DIAS * 86_400_000)),
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return ultimo?.kind === "piloto_ia" ? ultimo.em : null;
}

export async function noPiloto(lead: LeadDoPiloto): Promise<boolean> {
  return (await noPilotoDesde(lead)) != null;
}

/**
 * O cliente escolheu a Heloísa (botão da tela final ou mensagem). Devolve true
 * só na primeira vez, para o consultor ser avisado uma vez. A cobrança de
 * primeiro contato para (exceção 2 do piloto).
 */
export async function entrarNoPiloto(lead: LeadDoPiloto, via: "site" | "whatsapp"): Promise<boolean> {
  if (!pilotoLigado(lead.whatsapp) || !aceitaContatoAutomatizado(lead)) return false;
  const entrou = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`piloto:${chaveTelefone(lead.whatsapp) ?? lead.id}`}))`,
    );
    // O evento precisa existir NESTE cadastro (a ficha e a cobrança leem por ele).
    const [ultimo] = await tx
      .select({ kind: sql<string>`${interacoes.metadata} ->> 'kind'` })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, lead.id),
          eq(interacoes.tipo, "evento_sistema"),
          inArray(sql`${interacoes.metadata} ->> 'kind'`, KINDS),
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(1);
    if (ultimo?.kind === "piloto_ia") return false;
    await tx.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "evento_sistema",
      conteudo:
        via === "site"
          ? "O cliente escolheu seguir com a Heloísa na tela final da simulação (atendimento por IA, beta)."
          : "O cliente escolheu seguir com a Heloísa pelo WhatsApp (atendimento por IA, beta).",
      metadata: { kind: "piloto_ia", via, automatico: true } as never,
    });
    return true;
  });
  if (entrou) {
    await resolveSlaAlertsForLead(lead.id).catch((e) => console.error("[piloto] SLA não resolvido:", e));
  }
  return entrou;
}

/** Volta para o caminho de sempre. No-op para quem não está no piloto. */
export async function sairDoPiloto(lead: LeadDoPiloto, motivo: MotivoSaida): Promise<boolean> {
  if (!(await noPiloto(lead))) return false;
  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId: null,
    tipo: "evento_sistema",
    conteudo: `Saiu do atendimento por IA: ${MOTIVO_SAIDA_ROTULO[motivo]}.`,
    metadata: { kind: "piloto_ia_saiu", motivo, automatico: true } as never,
  });
  return true;
}

export type EstadoPiloto = { ativo: boolean; desde: Date; motivoSaida: string | null };

/** Para a ficha do lead: o último passo dele no piloto. Null = nunca escolheu a Heloísa. */
export async function estadoDoPiloto(lead: LeadDoPiloto): Promise<EstadoPiloto | null> {
  const [ultimo] = await db
    .select({
      kind: sql<string>`${interacoes.metadata} ->> 'kind'`,
      motivo: sql<string | null>`${interacoes.metadata} ->> 'motivo'`,
      em: interacoes.criadoEm,
    })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, lead.id),
        eq(interacoes.tipo, "evento_sistema"),
        inArray(sql`${interacoes.metadata} ->> 'kind'`, KINDS),
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  if (!ultimo) return null;
  const saiu = ultimo.kind === "piloto_ia_saiu";
  return {
    ativo: !saiu && pilotoLigado(lead.whatsapp),
    desde: ultimo.em,
    motivoSaida: saiu ? (MOTIVO_SAIDA_ROTULO[ultimo.motivo as MotivoSaida] ?? null) : null,
  };
}

/** Entre os cadastros do mesmo telefone, aquele em que o cliente escolheu a Heloísa por último. */
export async function leadDaEscolha(ids: string[]): Promise<string | null> {
  if (!ids.length) return null;
  const [r] = await db
    .select({ id: interacoes.leadId })
    .from(interacoes)
    .where(
      and(
        inArray(interacoes.leadId, ids),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'piloto_ia'`,
        gte(interacoes.criadoEm, new Date(Date.now() - VALIDADE_ESCOLHA_DIAS * 86_400_000)),
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return r?.id ?? null;
}
