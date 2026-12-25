import "server-only";

import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";

import { interacoes, leadDocumentos, leads, mensagensTemplate, reunioes } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  conversouComHeloisa,
  ehMensagemDeQuemConversou,
  MENSAGEM_JA_CONVERSOU,
  proximoPassoDaConversa,
  resumoDaConversa,
} from "@/lib/leads/conversou";
import { porCodigo } from "@/lib/mensagens/catalogo";
import { rotuloReuniao } from "@/lib/sdr/agendar";
import { renderTemplate, type TemplateLeadVars } from "@/lib/templates";
import { condicaoContatoHumano } from "@/lib/whatsapp/handoff";

/** Etapas em que a primeira mensagem do consultor ainda faz sentido. */
const ETAPAS = ["novo", "conversa_inicial", "aguardando_resposta", "reuniao_agendada"];

/** O que a mensagem do consultor pode retomar. */
export type ConversaPronta = { resumoConversa: string; proximoPasso: string };

/**
 * Dos leads pedidos, os que CONVERSARAM com a Heloísa (`conversouComHeloisa`) e
 * com quem nenhum consultor falou ainda: a primeira mensagem retoma a conversa em
 * vez de perguntar tudo de novo. Best-effort: falhou, vale o jeito de sempre.
 */
export async function conversasComHeloisa(leadIds: string[]): Promise<Map<string, ConversaPronta>> {
  const out = new Map<string, ConversaPronta>();
  const ids = Array.from(new Set(leadIds));
  if (ids.length === 0) return out;
  try {
    const kind = sql`${interacoes.metadata} ->> 'kind'`;
    const [cadastros, historico, documentos, marcadas] = await Promise.all([
      db
        .select({
          id: leads.id,
          valorCreditoCentavos: leads.valorCreditoCentavos,
          objetivoCadastro: leads.objetivoCredito,
          tipoImovel: leads.tipoImovel,
          situacaoImovel: leads.situacaoImovel,
          cidade: leads.cidade,
          objetivo: leads.qualifObjetivo,
          titularidade: leads.qualifTitularidade,
          imovelRegularizado: leads.qualifImovelRegularizado,
          pendencia: sql<string | null>`coalesce(${leads.qualifPendenciaJuridica}, ${leads.qualifPendenciaBloqueante})`,
          urgencia: leads.qualifUrgencia,
        })
        .from(leads)
        .where(and(inArray(leads.id, ids), eq(leads.produto, "CGI"), inArray(leads.status, ETAPAS))),
      db
        .select({
          leadId: interacoes.leadId,
          respondeu: sql<boolean>`bool_or(${interacoes.tipo} = 'whatsapp_recebido' and ${interacoes.metadata} ->> 'canal' = 'whatsapp_ia')`,
          valores: sql<boolean>`bool_or(coalesce(${kind} in ('cliente_confirmou_valores', 'heloisa_atualizou_valores'), false) or coalesce(${interacoes.metadata} ->> 'simulacao_enviada' = 'true', false))`,
          avaliou: sql<boolean>`bool_or(coalesce(${kind} = 'avaliacao_simulacao', false))`,
          estadoCivil: sql<boolean>`bool_or(coalesce(${kind} = 'estado_civil_informado', false))`,
          consultorFalou: sql<boolean>`bool_or(${condicaoContatoHumano()})`,
        })
        .from(interacoes)
        .where(inArray(interacoes.leadId, ids))
        .groupBy(interacoes.leadId),
      db
        .selectDistinct({ leadId: leadDocumentos.leadId })
        .from(leadDocumentos)
        .where(and(inArray(leadDocumentos.leadId, ids), eq(leadDocumentos.origem, "whatsapp"))),
      db
        .select({ leadId: reunioes.leadId, inicio: reunioes.inicio })
        .from(reunioes)
        .where(and(inArray(reunioes.leadId, ids), eq(reunioes.status, "agendada"), gt(reunioes.inicio, new Date())))
        .orderBy(asc(reunioes.inicio)),
    ]);
    const porLead = new Map(historico.map((h) => [h.leadId, h]));
    const comDocumento = new Set(documentos.map((d) => d.leadId));
    for (const c of cadastros) {
      const h = porLead.get(c.id);
      if (!h || h.consultorFalou) continue;
      const conversou = conversouComHeloisa({
        respondeu: !!h.respondeu,
        confirmouValores: !!h.valores,
        objetivo: c.objetivo,
        titularidade: c.titularidade,
        imovelRegularizado: c.imovelRegularizado,
        pendencia: c.pendencia,
        urgencia: c.urgencia,
        avaliouSimulacao: !!h.avaliou,
        estadoCivilInformado: !!h.estadoCivil,
        mandouDocumento: comDocumento.has(c.id),
      });
      if (!conversou) continue;
      const reuniao = marcadas.find((m) => m.leadId === c.id);
      out.set(c.id, {
        resumoConversa: resumoDaConversa(c),
        proximoPasso: proximoPassoDaConversa(reuniao ? { rotulo: rotuloReuniao(reuniao.inicio) } : null),
      });
    }
  } catch (e) {
    console.error("[conversa] leitura do que o cliente contou falhou:", e);
  }
  return out;
}

/** O texto do playbook para quem já conversou (Configurações → Mensagens) ou o padrão. */
export async function modeloDeQuemConversou(): Promise<{ id: string; conteudo: string }> {
  const rows = await db
    .select({ id: mensagensTemplate.id, conteudo: mensagensTemplate.conteudo })
    .from(mensagensTemplate)
    .where(and(eq(mensagensTemplate.ativa, true), eq(mensagensTemplate.produto, "CGI")))
    .orderBy(asc(mensagensTemplate.ordem))
    .catch(() => []);
  return (
    rows.find((r) => ehMensagemDeQuemConversou(r.conteudo)) ?? {
      id: porCodigo("1").id,
      conteudo: MENSAGEM_JA_CONVERSOU,
    }
  );
}

/** Mensagem pronta para UM lead, ou null quando vale o jeito de sempre. */
export async function primeiraMensagemDoConsultor(
  lead: Omit<TemplateLeadVars, "consultor" | "sindico"> & { id: string },
  consultorNome: string | null,
): Promise<{ id: string; texto: string } | null> {
  const conversa = (await conversasComHeloisa([lead.id])).get(lead.id);
  if (!conversa) return null;
  const modelo = await modeloDeQuemConversou();
  return {
    id: modelo.id,
    texto: renderTemplate(modelo.conteudo, { ...lead, consultor: consultorNome, ...conversa }),
  };
}
