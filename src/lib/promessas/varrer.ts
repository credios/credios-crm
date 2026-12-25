import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { interacoes, promessasContato } from "../../../db/schema";
import { db } from "@/lib/db";
import { avisarPromessa, donoEhGabriel } from "@/lib/promessas/avisar";
import { avisoDevido } from "@/lib/promessas/regras";
import { conferirPromessa, seguro } from "@/lib/promessas/registrar";

const MAX_POR_VARREDURA = 60;

/**
 * Cron de 5 em 5 minutos (sla-check): confere cada promessa aberta (alguém já
 * falou?) e manda o aviso devido — lembrete 30 min antes, cobrança quando
 * vence, e uma hora depois se o dono for quem recebe a cobrança.
 */
export async function varrerPromessas(agora: Date = new Date()): Promise<{ abertas: number; avisos: number }> {
  return seguro("varredura", { abertas: 0, avisos: 0 }, async () => {
    const abertas = await db
      .select({ leadId: promessasContato.leadId })
      .from(promessasContato)
      .where(eq(promessasContato.status, "aberta"))
      // As já cobradas ficam por último: não podem tomar a vez das que ainda
      // precisam de aviso.
      .orderBy(sql`(${promessasContato.alertaEm} is not null)`, asc(promessasContato.prometidaPara))
      .limit(MAX_POR_VARREDURA);

    let avisos = 0;
    for (const { leadId } of abertas) {
      const p = await conferirPromessa(leadId);
      if (!p) continue;
      const aviso = avisoDevido(p, agora, await donoEhGabriel(p));
      if (!aviso) continue;

      // Reserva o aviso antes de enviar: duas varreduras juntas não duplicam.
      const coluna =
        aviso === "lembrete"
          ? promessasContato.lembreteEm
          : aviso === "vencida"
            ? promessasContato.alertaEm
            : promessasContato.escaladaEm;
      const set =
        aviso === "lembrete" ? { lembreteEm: agora } : aviso === "vencida" ? { alertaEm: agora } : { escaladaEm: agora };
      const reservado = await db
        .update(promessasContato)
        .set(set)
        .where(and(eq(promessasContato.id, p.id), eq(promessasContato.status, "aberta"), isNull(coluna)))
        .returning({ id: promessasContato.id });
      if (!reservado.length) continue;

      const saiu = await avisarPromessa(p, aviso, agora).catch((e) => {
        console.error("[promessas] aviso falhou:", e);
        return false;
      });
      if (!saiu) {
        // Não saiu por canal nenhum: libera para a próxima varredura tentar.
        await db
          .update(promessasContato)
          .set(aviso === "lembrete" ? { lembreteEm: null } : aviso === "vencida" ? { alertaEm: null } : { escaladaEm: null })
          .where(eq(promessasContato.id, p.id));
        continue;
      }
      avisos++;
      if (aviso === "vencida") {
        await db.insert(interacoes).values({
          leadId,
          autorId: null,
          tipo: "evento_sistema",
          conteudo: "⏰ Passou da hora combinada com o cliente e não há contato registrado. Equipe avisada.",
          metadata: { kind: "promessa_vencida", automatico: true, promessa_id: p.id } as never,
        });
      }
    }
    return { abertas: abertas.length, avisos };
  });
}
