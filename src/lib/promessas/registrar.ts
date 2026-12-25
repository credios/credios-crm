import { and, asc, eq, gt, isNotNull, sql } from "drizzle-orm";

import { interacoes, leads, promessasContato, reunioes } from "../../../db/schema";
import { db } from "@/lib/db";
import { quemFala } from "@/lib/leads/numero-consultor";
import { lerHorarioPedido, prometerNaSala, prometerPara } from "@/lib/promessas/hora";
import { cumprePromessa, ehTentativa, TIPOS_QUE_CUMPREM, type MotivoPromessa } from "@/lib/promessas/regras";
import type { PromessaDita } from "@/lib/promessas/texto";
import { isSystemTerminal } from "@/lib/status/canonical";

// Promessa de contato com hora (owner, 25/12/2026; migration 0066).
//
// A hora só é dita ao cliente se a linha foi gravada: sem a tabela, com a chave
// PROMESSA_COM_HORA=off ou com qualquer erro, `abrirPromessa` devolve null e
// quem chama usa o texto sem hora.

export type Promessa = typeof promessasContato.$inferSelect;

export function promessasLigadas(): boolean {
  return process.env.PROMESSA_COM_HORA !== "off";
}

/** Tabela ainda não criada (0066 não aplicada). */
export function ehTabelaAusente(e: unknown): boolean {
  for (let x = e as { code?: string; cause?: unknown } | null | undefined, i = 0; x && i < 5; i++) {
    if (x.code === "42P01") return true;
    x = x.cause as typeof x;
  }
  return false;
}

let avisouAusencia = false;
/** Leituras e gravações da promessa nunca derrubam quem chamou. */
export async function seguro<T>(rotulo: string, padrao: T, f: () => Promise<T>): Promise<T> {
  if (!promessasLigadas()) return padrao;
  try {
    return await f();
  } catch (e) {
    if (ehTabelaAusente(e)) {
      if (!avisouAusencia) console.warn("[promessas] tabela ausente (aplicar a 0066) — seguindo sem hora");
      avisouAusencia = true;
    } else {
      console.error(`[promessas] ${rotulo} falhou:`, e);
    }
    return padrao;
  }
}

export async function promessaAberta(leadId: string): Promise<Promessa | null> {
  return seguro("leitura", null, async () => {
    const [p] = await db
      .select()
      .from(promessasContato)
      .where(and(eq(promessasContato.leadId, leadId), eq(promessasContato.status, "aberta")))
      .limit(1);
    return p ?? null;
  });
}

type Consultor = { id: string; nome: string; email: string };

/**
 * Registra "alguém vai falar com você" e devolve o que dizer ao cliente.
 *  - mensagem nova não empurra a hora já combinada;
 *  - pedido de horário do cliente troca a hora;
 *  - sala de espera só antecipa;
 *  - já vencida: situação "atrasada" (pedido de desculpas, sem hora nova).
 */
export async function abrirPromessa(p: {
  leadId: string;
  consultor: Consultor | null;
  motivo: MotivoPromessa;
  assunto?: string | null;
  /** Horário que o cliente pediu, "AAAA-MM-DDTHH:MM". */
  pedido?: string | null;
  /** Só para a equipe: o cliente não ouviu hora nenhuma. */
  silenciosa?: boolean;
  agora?: Date;
}): Promise<PromessaDita | null> {
  if (!p.consultor) return null;
  const consultor = p.consultor;
  const agora = p.agora ?? new Date();
  const quem = quemFala(consultor);
  return seguro<PromessaDita | null>("abertura", null, async () => {
    const pedido = lerHorarioPedido(p.pedido);
    const alvo = p.motivo === "na_sala" ? prometerNaSala(agora) : prometerPara(agora, pedido);
    const assunto = p.assunto?.replace(/\s+/g, " ").trim().slice(0, 240) || null;

    // Duas voltas: se outra rodada criar a promessa entre a leitura e a
    // gravação, a segunda volta encontra a linha dela.
    for (let volta = 0; volta < 2; volta++) {
      const [aberta] = await db
        .select()
        .from(promessasContato)
        .where(and(eq(promessasContato.leadId, p.leadId), eq(promessasContato.status, "aberta")))
        .limit(1);

      if (aberta) {
        const trocouHora = alvo.pedida;
        const antecipa = p.motivo === "na_sala" && alvo.para < aberta.prometidaPara;
        if (trocouHora || antecipa) {
          await db
            .update(promessasContato)
            .set({
              prometidaPara: alvo.para,
              horaPedida: alvo.pedida,
              motivo: p.motivo,
              consultorId: consultor.id,
              ...(assunto ? { assunto } : {}),
              ...(p.silenciosa ? {} : { ditaAoCliente: true }),
              lembreteEm: null,
              alertaEm: null,
              escaladaEm: null,
              adiadaEm: null,
            })
            .where(and(eq(promessasContato.id, aberta.id), eq(promessasContato.status, "aberta")));
          return { situacao: "nova", ...alvo, quem };
        }
        const venceu = agora >= aberta.prometidaPara;
        // Era só um lembrete para a equipe e agora o cliente vai ouvir a hora.
        // Se já tinha passado, vale uma nova: ele nunca soube da primeira.
        if (!p.silenciosa && !aberta.ditaAoCliente) {
          const hora = venceu
            ? alvo
            : { para: aberta.prometidaPara, pedida: aberta.horaPedida, ajustada: false };
          await db
            .update(promessasContato)
            .set({
              consultorId: consultor.id,
              motivo: p.motivo,
              ...(assunto ? { assunto } : {}),
              ditaAoCliente: true,
              prometidaPara: hora.para,
              horaPedida: hora.pedida,
              ...(venceu ? { lembreteEm: null, alertaEm: null, escaladaEm: null, adiadaEm: null } : {}),
            })
            .where(and(eq(promessasContato.id, aberta.id), eq(promessasContato.status, "aberta")));
          return { situacao: "nova", ...hora, quem };
        }
        // Dono trocado: a hora continua, quem fala muda.
        if (assunto || aberta.consultorId !== consultor.id) {
          await db
            .update(promessasContato)
            .set({ consultorId: consultor.id, ...(assunto ? { assunto } : {}) })
            .where(eq(promessasContato.id, aberta.id));
        }
        return {
          situacao: venceu ? "atrasada" : "mantida",
          para: aberta.prometidaPara,
          pedida: aberta.horaPedida,
          ajustada: false,
          quem,
        };
      }

      const criada = await db
        .insert(promessasContato)
        .values({
          leadId: p.leadId,
          consultorId: consultor.id,
          motivo: p.motivo,
          assunto,
          criadaEm: agora,
          prometidaPara: alvo.para,
          horaPedida: alvo.pedida,
          ditaAoCliente: !p.silenciosa,
        })
        .onConflictDoNothing()
        .returning({ id: promessasContato.id });
      if (criada.length) return { situacao: "nova", ...alvo, quem };
    }
    return null;
  });
}

/** O lead mudou de dono: a promessa aberta vai junto, com a mesma hora. */
export async function transferirPromessa(leadId: string, consultorId: string): Promise<void> {
  await seguro("transferência", undefined, async () => {
    await db
      .update(promessasContato)
      // Zera o lembrete para o novo dono também ser avisado antes da hora.
      .set({ consultorId, lembreteEm: null })
      .where(and(eq(promessasContato.leadId, leadId), eq(promessasContato.status, "aberta")));
  });
}

export async function encerrarPromessa(
  leadId: string,
  status: "cumprida" | "cancelada",
  por: string,
): Promise<boolean> {
  return seguro("encerramento", false, async () => {
    const r = await db
      .update(promessasContato)
      .set({ status, encerradaEm: new Date(), encerradaPor: por.slice(0, 60) })
      .where(and(eq(promessasContato.leadId, leadId), eq(promessasContato.status, "aberta")))
      .returning({ id: promessasContato.id });
    return r.length > 0;
  });
}

/** Espelho em SQL de `cumprePromessa` (regras.ts): o consultor falou com o cliente. */
export function condicaoCumpre(leadId: string) {
  const tipos = sql.join(
    TIPOS_QUE_CUMPREM.map((t) => sql`${t}`),
    sql`, `,
  );
  return and(
    eq(interacoes.leadId, leadId),
    isNotNull(interacoes.autorId),
    sql`coalesce(${interacoes.metadata} ->> 'entrega', '') <> 'enviando'`,
    sql`coalesce(${interacoes.metadata} ->> 'desfecho', '') <> 'no_show'`,
    sql`(${interacoes.tipo}::text in (${tipos})
      or (${interacoes.tipo}::text = 'ligacao'
        and coalesce(${interacoes.metadata} ->> 'atendida', ${interacoes.metadata} ->> 'atendeu', 'true') <> 'false')
      or (${interacoes.tipo}::text = 'anotacao'
        and (coalesce(${interacoes.metadata} ->> 'contato', '') = 'true' or ${interacoes.conteudo} = 'Último contato registrado')))`,
  );
}

/** Registros humanos depois da promessa que interessam (contato ou tentativa). */
async function registrosDepois(leadId: string, desde: Date) {
  const tipos = sql.join(
    [...TIPOS_QUE_CUMPREM, "ligacao", "anotacao"].map((t) => sql`${t}`),
    sql`, `,
  );
  return db
    .select({
      tipo: interacoes.tipo,
      conteudo: interacoes.conteudo,
      metadata: interacoes.metadata,
      criadoEm: interacoes.criadoEm,
    })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        isNotNull(interacoes.autorId),
        gt(interacoes.criadoEm, desde),
        sql`${interacoes.tipo}::text in (${tipos})`,
        // Mensagem ainda saindo pela caixa de entrada não conta como enviada.
        sql`coalesce(${interacoes.metadata} ->> 'entrega', '') <> 'enviando'`,
      ),
    )
    .orderBy(asc(interacoes.criadoEm))
    .limit(50);
}

/** Alguém da equipe mudou o status do lead depois da promessa? */
async function encerradoDepois(leadId: string, desde: Date): Promise<boolean> {
  const r = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "mudanca_status"),
        isNotNull(interacoes.autorId),
        gt(interacoes.criadoEm, desde),
      ),
    )
    .limit(1);
  return r.length > 0;
}

/**
 * Confere a promessa do lead contra o que aconteceu desde que foi feita:
 * contato do consultor cumpre; lead encerrado ou reunião marcada cancela;
 * ligação sem resposta dá mais um prazo, uma vez só. Chamado a cada registro
 * (resolveSlaAlertsForLead) e pela varredura de 5 em 5 minutos.
 */
export async function conferirPromessa(leadId: string): Promise<Promessa | null> {
  return seguro("conferência", null, async () => {
    const p = await promessaAberta(leadId);
    if (!p) return null;

    const registros = await registrosDepois(leadId, p.criadaEm);
    const contato = registros.find((r) => cumprePromessa(r));
    if (contato) {
      await encerrarPromessa(leadId, "cumprida", contato.tipo);
      return null;
    }

    const [lead] = await db
      .select({ status: leads.status })
      .from(leads)
      .where(eq(leads.id, leadId))
      .limit(1);
    // "voltou_a_escrever" e "resposta_pendente" nascem com o lead já encerrado:
    // só caem se alguém da equipe encerrar o lead depois delas.
    const nasceuEncerrada = p.motivo === "voltou_a_escrever" || p.motivo === "resposta_pendente";
    const encerrado = !!lead && isSystemTerminal(lead.status);
    if (!lead || (encerrado && (!nasceuEncerrada || (await encerradoDepois(leadId, p.criadaEm))))) {
      await encerrarPromessa(leadId, "cancelada", lead ? `status ${lead.status}` : "sem lead");
      return null;
    }

    if (p.motivo !== "na_sala") {
      const [reuniao] = await db
        .select({ id: reunioes.id })
        .from(reunioes)
        .where(
          and(
            eq(reunioes.leadId, leadId),
            eq(reunioes.status, "agendada"),
            gt(reunioes.createdAt, p.criadaEm),
            sql`${reunioes.inicio} > now()`,
          ),
        )
        .limit(1);
      if (reuniao) {
        await encerrarPromessa(leadId, "cancelada", "reunião marcada");
        return null;
      }
    }

    const tentativa = registros.filter(ehTentativa).at(-1);
    if (tentativa && !p.adiadaEm) {
      const nova = prometerPara(tentativa.criadoEm).para;
      if (nova > p.prometidaPara) {
        const [atual] = await db
          .update(promessasContato)
          .set({ prometidaPara: nova, adiadaEm: new Date(), lembreteEm: null, alertaEm: null, escaladaEm: null })
          .where(and(eq(promessasContato.id, p.id), eq(promessasContato.status, "aberta")))
          .returning();
        return atual ?? null;
      }
    }
    return p;
  });
}
