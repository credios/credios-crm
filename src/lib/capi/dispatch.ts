// ============================================================================
// CAPI dispatcher — Conversions API da Meta
// ============================================================================
// Quais eventos saem e com que valor: src/lib/capi/regras.ts.
// Um envio por lead+evento: src/lib/capi/registro.ts.
// Sem env vars configuradas o adapter devolve `skipped` (não é erro).
// ============================================================================

import { clienteConfirmouValores } from "@/lib/leads/confirmacao-valores";

import { metaCapiAdapter } from "./meta";
import { decidirMidia, imovelAConferir, valorDoEvento, type EventoMeta } from "./regras";
import { enviarEventoUmaVez } from "./registro";
import type { CapiAdapter, CapiResult, LeadConversionInput } from "./types";

// Só Meta. Os adapters de TikTok e LinkedIn saíram em 2026-10-28 (nenhum lead
// dessas origens na história); voltam pelo git se houver campanha lá.
const ADAPTERS: CapiAdapter[] = [metaCapiAdapter];

export async function dispatchCapi(input: LeadConversionInput): Promise<CapiResult[]> {
  const results = await Promise.all(
    ADAPTERS.map(async (adapter) => {
      try {
        return await adapter.send(input);
      } catch (err) {
        return {
          ok: false as const,
          platform: adapter.platform,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );

  for (const r of results) {
    if (!r.ok && !("skipped" in r && r.skipped)) {
      console.error(`[capi] ${r.platform} falhou no evento ${input.event}:`, r.error);
    }
  }

  return results;
}

export type CapiLeadFields = {
  id: string;
  produto?: string | null;
  status?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  nome?: string | null;
  cidade?: string | null;
  estado?: string | null;
  fbclid?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  clientIp?: string | null;
  clientUserAgent?: string | null;
  paginaEntrada?: string | null;
  objetivoCredito?: string | null;
  valorImovelCentavos?: number | null;
  /** Obrigatório de propósito: sem ele um valor já conferido sairia sem valor. */
  valoresRevisadoEm: Date | null;
  valoresRevisadoAcao?: string | null;
  valoresSuspeitos?: unknown;
  valorCreditoCentavos?: number | null;
  tipoImovel?: string | null;
  tipoImovelDetalhes?: string | null;
  parceiroId?: string | null;
  parceiroPortalId?: string | null;
  origem?: string | null;
  createdAt?: Date | null;
};

/** Envia UM evento do lead (uma vez por lead+evento). */
export async function capiEvento(
  lead: CapiLeadFields,
  evento: EventoMeta,
  opts: { origem: "site" | "crm"; eventId?: string | null; quando?: Date } = { origem: "crm" },
): Promise<void> {
  // Indicação de parceiro não veio de mídia: não alimenta o algoritmo.
  if (lead.parceiroId || lead.parceiroPortalId) return;
  // Teste da equipe (navegador marcado em credios.com.br/interno) também não.
  if (lead.origem === "Teste Interno") return;

  const eventId = opts.eventId?.trim() || `${lead.id}:${evento}`;
  // Imóvel que parece digitado errado: o evento sai, mas sem valor.
  const aConferir = imovelAConferir(lead) && !(await clienteConfirmouValores(lead.id));
  const value = valorDoEvento(evento, aConferir ? null : lead.valorImovelCentavos);
  await enviarEventoUmaVez(lead.id, evento, eventId, value, () =>
    dispatchCapi({
      event: evento,
      eventTime: opts.quando ?? new Date(),
      eventId,
      origem: opts.origem,
      email: lead.email ?? null,
      phone: lead.whatsapp ?? null,
      firstName: lead.nome?.split(" ")[0] ?? null,
      city: lead.cidade ?? null,
      state: lead.estado ?? null,
      externalId: lead.id,
      value,
      currency: "BRL",
      fbclid: lead.fbclid ?? null,
      fbp: lead.fbp ?? null,
      fbc: lead.fbc ?? null,
      eventSourceUrl: lead.paginaEntrada ?? null,
      clientIp: lead.clientIp ?? null,
      clientUserAgent: lead.clientUserAgent ?? null,
    }),
  );
}

/**
 * Eventos do cadastro no site — o par dos eventos do pixel.
 *
 *   parcial (sem objetivo de crédito) → só `PartialLead`
 *   completo e não recusado → `SimDone` sempre; `Lead` e `LeadPlus` conforme
 *   `decidirMidia` (a MESMA decisão devolvida ao navegador)
 *
 * `metaEventId` é o eventID gerado no navegador: pixel e servidor só
 * deduplicam com nome + id idênticos.
 */
export async function capiOnLeadCreated(
  lead: CapiLeadFields,
  metaEventId: string | null | undefined,
  score: number | null,
): Promise<void> {
  if (lead.status === "desqualificado") return; // recusado pela pré-qualificação
  const quando = new Date();
  if (!lead.objetivoCredito) {
    await capiEvento(lead, "PartialLead", { origem: "site", quando });
    return;
  }

  const decisao = decidirMidia(lead, score);
  const eventos: EventoMeta[] = ["SimDone"];
  if (decisao.lead) eventos.push("Lead");
  if (decisao.leadPlus) eventos.push("LeadPlus");
  await Promise.all(
    eventos.map((evento) =>
      capiEvento(lead, evento, { origem: "site", eventId: metaEventId, quando }),
    ),
  );
}

const ETAPAS_DOCUMENTACAO = new Set([
  "aguardando_documentacao",
  "documentacao_enviada",
  "aguardando_cadastro",
]);

/** Eventos de etapa do CRM. Cada um sai uma única vez por lead. */
export async function capiOnStageChange(lead: CapiLeadFields, newStatus: string): Promise<void> {
  const eventos: EventoMeta[] = [];
  if (newStatus === "reuniao_agendada") eventos.push("Schedule");
  if (ETAPAS_DOCUMENTACAO.has(newStatus)) eventos.push("SubmitApplication");
  // Quem pula direto pra negociação também passou pela documentação.
  if (newStatus === "em_negociacao") eventos.push("SubmitApplication", "InNegotiation");
  if (newStatus === "fechado") eventos.push("Purchase");
  for (const evento of eventos) {
    await capiEvento(lead, evento, { origem: "crm" });
  }
}
