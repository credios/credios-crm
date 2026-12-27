import { and, desc, eq, gte, inArray, ne, notInArray, sql } from "drizzle-orm";

import { interacoes, leads, reunioes } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  MOTIVO_SAIDA_ROTULO,
  VALIDADE_ESCOLHA_DIAS,
  veioDaVarianteIa,
  type MotivoSaida,
} from "@/lib/piloto/regras";
import { aceitaContatoAutomatizado } from "@/lib/produtos";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { pilotoIaLigado, sqlNoPiloto } from "@/lib/piloto/sql";
import { chaveTelefone, contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { chaveLigadaPara } from "@/lib/whatsapp/chaves";

// Quem está no piloto de atendimento por IA. O estado mora na timeline, sem
// tabela nova: `piloto_ia` = escolheu a Heloísa; `piloto_ia_saiu` = voltou para
// o caminho de sempre. Vale o evento mais recente do TELEFONE (o cliente pode
// ter dois cadastros no mesmo número), sem contar cadastro já encerrado.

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
const ENCERRADOS = ["fechado", "perdido", "desqualificado"];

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
        notInArray(leads.status, ENCERRADOS),
        eq(interacoes.tipo, "evento_sistema"),
        inArray(sql`${interacoes.metadata} ->> 'kind'`, KINDS),
        gte(interacoes.criadoEm, new Date(Date.now() - VALIDADE_ESCOLHA_DIAS * 86_400_000)),
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return ultimo?.kind === "piloto_ia" ? ultimo.em : null;
}

/** Há reunião por vir em algum cadastro deste telefone? */
async function temReuniaoMarcada(lead: LeadDoPiloto): Promise<boolean> {
  const chave = chaveTelefone(lead.whatsapp);
  if (!chave) return false;
  const [r] = await db
    .select({ id: reunioes.id })
    .from(reunioes)
    .innerJoin(leads, eq(leads.id, reunioes.leadId))
    .where(
      and(
        sql`public.wa_chave(${leads.whatsapp}) = ${chave}`,
        eq(reunioes.status, "agendada"),
        gte(reunioes.fim, new Date()),
      ),
    )
    .limit(1);
  return !!r;
}

export async function noPiloto(lead: LeadDoPiloto): Promise<boolean> {
  return (await noPilotoDesde(lead)) != null;
}

/**
 * O cliente escolheu a Heloísa (botão da tela final ou mensagem). Devolve true
 * só na primeira vez, para o consultor ser avisado uma vez. A cobrança de
 * primeiro contato para (exceção 2 do piloto). Quem pediu para parar as
 * mensagens não entra: a Heloísa não pode escrever, então o caso é do consultor.
 * Quem já tem reunião marcada também não: a reunião vale, e a Heloísa atende
 * como atende hoje quem marcou pelo site.
 */
export async function entrarNoPiloto(lead: LeadDoPiloto, via: "site" | "whatsapp"): Promise<boolean> {
  if (!pilotoLigado(lead.whatsapp) || !aceitaContatoAutomatizado(lead)) return false;
  if ((await contatoBloqueado(lead.whatsapp)) || (await temReuniaoMarcada(lead))) return false;
  const chave = chaveTelefone(lead.whatsapp);
  const entrou = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`piloto:${chave ?? lead.id}`}))`);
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
    // Simulou de novo com o mesmo número: o atendimento segue aqui. Sem encerrar
    // o cadastro antigo, o cron o dava como parado e tirava os dois do piloto.
    // clock_timestamp(): dentro da transação, now() daria a mesma hora aos dois.
    const outros = chave
      ? await tx
          .select({ id: leads.id })
          .from(leads)
          .where(
            and(
              sql`public.wa_chave(${leads.whatsapp}) = ${chave}`,
              ne(leads.id, lead.id),
              sql.raw(sqlNoPiloto("leads.id")),
            ),
          )
      : [];
    if (outros.length) {
      await tx.insert(interacoes).values(
        outros.map((o) => ({
          leadId: o.id,
          autorId: null,
          tipo: "evento_sistema" as const,
          conteudo: "O cliente simulou de novo com este número: o atendimento por IA segue no outro cadastro dele.",
          metadata: { kind: "piloto_ia_saiu", motivo: "outro_caminho", segue_em: lead.id, automatico: true } as never,
          criadoEm: sql`clock_timestamp()`,
        })),
      );
    }
    await tx.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      // Um milissegundo à frente da saída acima: empate deixaria a ordem ao acaso.
      criadoEm: sql`clock_timestamp() + interval '1 millisecond'`,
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
  await registrarSaida(lead.id, motivo);
  return true;
}

/** Grava a saída neste cadastro, sem conferir. Fora do cron do piloto, use `sairDoPiloto`. */
export async function registrarSaida(leadId: string, motivo: MotivoSaida): Promise<void> {
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "evento_sistema",
    conteudo: `Saiu do atendimento por IA: ${MOTIVO_SAIDA_ROTULO[motivo]}.`,
    metadata: { kind: "piloto_ia_saiu", motivo, automatico: true } as never,
  });
}

/** Reunião marcada, por qualquer caminho: quem conduz passa a ser o consultor. Nunca lança. */
export async function sairAoMarcarReuniao(leadId: string): Promise<void> {
  if (!pilotoIaLigado()) return;
  try {
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (lead) await sairDoPiloto(lead, "marcou_reuniao");
  } catch (e) {
    console.error("[piloto] saída por reunião não gravada:", e);
  }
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

/**
 * Entre os cadastros do mesmo telefone, aquele em que o cliente está com a
 * Heloísa. Null se o último passo foi sair do piloto (reunião, pessoa, parada).
 */
export async function leadDaEscolha(ids: string[]): Promise<string | null> {
  if (!ids.length) return null;
  const [r] = await db
    .select({ id: interacoes.leadId, kind: sql<string>`${interacoes.metadata} ->> 'kind'` })
    .from(interacoes)
    .where(
      and(
        inArray(interacoes.leadId, ids),
        eq(interacoes.tipo, "evento_sistema"),
        inArray(sql`${interacoes.metadata} ->> 'kind'`, KINDS),
        gte(interacoes.criadoEm, new Date(Date.now() - VALIDADE_ESCOLHA_DIAS * 86_400_000)),
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  return r?.kind === "piloto_ia" ? r.id : null;
}
