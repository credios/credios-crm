import "server-only";

import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm";

import { interacoes, promessasContato, reunioes } from "../../../db/schema";
import { cadenciaDoLead } from "@/lib/cadencia/config";
import type { CadenciaStatus } from "@/lib/cadencia/tipos";
import { endOfDayBrt, todayYmdBrt, toYmdInBrt } from "@/lib/datetime/brt";
import { db } from "@/lib/db";
import { conversasComHeloisa, type ConversaPronta } from "@/lib/leads/conversa-heloisa";
import { seguro } from "@/lib/promessas/registrar";
import { cabeRetomarConversa } from "@/lib/promessas/regras";
import { INICIO_OBRIGATORIO } from "@/lib/reunioes/desfecho";
import { isSystemTerminal } from "@/lib/status/canonical";
import { condicaoContatoHumano } from "@/lib/whatsapp/handoff";

import type { FatosDaSugestao } from "./sugestao";

// O que já aconteceu com cada cliente, para `sugerirMensagem`. Em lote: a ficha
// pede um lead, a Minha mesa pede a fila inteira com o mesmo número de consultas.

export type LeadParaFatos = {
  id: string;
  produto: string;
  status: string;
  ultimoContato: Date | null;
  atribuidoEm: Date | null;
  createdAt: Date;
  cadenciaPasso: number | null;
  cadenciaProximaEm: Date | null;
};

export type FatosDoLead = {
  fatos: FatosDaSugestao;
  /** Primeira mensagem do cliente ainda sem resposta. */
  esperandoDesde: Date | null;
  /** O que a mensagem pode citar. */
  conversa: ConversaPronta | null;
  reuniao: { inicio: Date; meetLink: string | null } | null;
};

const DIA_MS = 86_400_000;
/** Depois disso, "a gente não se encontrou" já não faz sentido: retoma-se o assunto. */
const DIAS_FALTA_RECENTE = 7;

const dias = (desde: Date, ate: Date) => Math.max(0, Math.floor((ate.getTime() - desde.getTime()) / DIA_MS));

export async function fatosDosLeads(
  leads: LeadParaFatos[],
  contexto: { cadencias: CadenciaStatus[]; esperando: Map<string, Date> },
): Promise<Map<string, FatosDoLead>> {
  const saida = new Map<string, FatosDoLead>();
  const ids = Array.from(new Set(leads.map((l) => l.id)));
  if (ids.length === 0) return saida;
  const agora = new Date();

  const [historico, conversas, encontros, promessas] = await Promise.all([
    db
      .select({
        leadId: interacoes.leadId,
        falou: sql<boolean>`coalesce(bool_or(${condicaoContatoHumano()}), false)`,
        // Conversa de verdade: mudar a etapa e registrar a falta não são.
        contatoEm: sql<string | null>`max(${interacoes.criadoEm}) filter (where ${condicaoContatoHumano()}
          and ${interacoes.tipo}::text <> 'mudanca_status'
          and coalesce(${interacoes.metadata} ->> 'desfecho', '') not in ('no_show', 'consultor_ausente'))`,
        etapaEm: sql<string | null>`max(${interacoes.criadoEm}) filter (where ${interacoes.tipo}::text = 'mudanca_status')`,
      })
      .from(interacoes)
      .where(inArray(interacoes.leadId, ids))
      .groupBy(interacoes.leadId),
    conversasComHeloisa(leads.filter((l) => l.produto === "CGI").map((l) => l.id)),
    db
      .select({
        leadId: reunioes.leadId,
        status: reunioes.status,
        inicio: reunioes.inicio,
        fim: reunioes.fim,
        meetLink: reunioes.meetLink,
      })
      .from(reunioes)
      .where(
        and(
          inArray(reunioes.leadId, ids),
          or(
            eq(reunioes.status, "agendada"),
            and(
              eq(reunioes.status, "no_show"),
              gt(reunioes.inicio, new Date(agora.getTime() - DIAS_FALTA_RECENTE * DIA_MS)),
            ),
          ),
        ),
      )
      .orderBy(asc(reunioes.inicio)),
    seguro("sugestão", [] as { leadId: string; motivo: string }[], () =>
      db
        .select({ leadId: promessasContato.leadId, motivo: promessasContato.motivo })
        .from(promessasContato)
        .where(and(inArray(promessasContato.leadId, ids), eq(promessasContato.status, "aberta"))),
    ),
  ]);

  const porLead = new Map(historico.map((h) => [h.leadId, h]));
  const fimDeHoje = endOfDayBrt(todayYmdBrt(agora));
  const data = (v: string | null | undefined) => (v ? new Date(v) : null);

  for (const lead of leads) {
    const h = porLead.get(lead.id);
    const contatoEm = data(h?.contatoEm);
    const etapaEm = data(h?.etapaEm);
    const minhas = encontros.filter((r) => r.leadId === lead.id);
    const futura = minhas.find((r) => r.status === "agendada" && r.inicio > agora) ?? null;
    const semDesfecho = minhas.some(
      (r) =>
        r.status === "agendada" &&
        r.fim < agora &&
        // Das antigas, a etapa que mudou depois da reunião já diz que ela aconteceu.
        (r.inicio >= INICIO_OBRIGATORIO || !etapaEm || etapaEm < r.inicio),
    );
    const falta = minhas.filter((r) => r.status === "no_show").at(-1) ?? null;
    const promessa = promessas.find((p) => p.leadId === lead.id);
    const esperandoDesde = contexto.esperando.get(lead.id) ?? null;
    const conversa = conversas.get(lead.id) ?? null;

    const cad = cadenciaDoLead(contexto.cadencias, lead);
    const passo =
      lead.cadenciaPasso != null && lead.cadenciaProximaEm && lead.cadenciaProximaEm <= fimDeHoje
        ? cad?.passos[lead.cadenciaPasso]
        : undefined;
    const referencia = lead.ultimoContato ?? lead.atribuidoEm ?? lead.createdAt;

    saida.set(lead.id, {
      esperandoDesde,
      conversa,
      reuniao: futura ? { inicio: futura.inicio, meetLink: futura.meetLink } : null,
      fatos: {
        produto: lead.produto,
        status: lead.status,
        encerrado: isSystemTerminal(lead.status),
        consultorFalou: !!h?.falou,
        conversouComHeloisa: !!conversa,
        reuniaoSemDesfecho: semDesfecho,
        promessa: promessa ? { retoma: cabeRetomarConversa(promessa.motivo) } : null,
        clienteEsperando: !!esperandoDesde,
        faltouReuniao: !!falta && !futura && (!contatoEm || contatoEm < falta.inicio),
        reuniaoFutura: futura ? { hoje: toYmdInBrt(futura.inicio) === todayYmdBrt(agora) } : null,
        diasSemContato: dias(referencia, agora),
        contatoNaEtapa: !!contatoEm && (!etapaEm || contatoEm > etapaEm),
        tarefa: passo
          ? {
              tipo: passo.tipo,
              templateId: passo.templateId,
              atrasoDias: dias(lead.cadenciaProximaEm!, agora),
            }
          : null,
      },
    });
  }
  return saida;
}
