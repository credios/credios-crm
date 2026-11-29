// ============================================================================
// Meta Conversions API (CAPI) adapter
// ============================================================================
// Spec: https://developers.facebook.com/docs/marketing-api/conversions-api/
//
// Env vars:
//   META_PIXEL_ID         - ID do Pixel (ex: 1234567890)
//   META_ACCESS_TOKEN     - System User token com permissão de manage_ads
//   META_TEST_EVENT_CODE  - opcional; usado pra testar em modo "test events" antes de live
//
// Nomes de evento e valores: src/lib/capi/regras.ts.
// ============================================================================

import { hashEmail, hashName, hashPhone, sha256Hex } from "./hashing";
import type { CapiAdapter, CapiResult, LeadConversionInput } from "./types";

const META_API_VERSION = "v25.0";

/**
 * `action_source` diz ao Meta ONDE a conversão aconteceu.
 *
 *   ação do visitante no site → "website" (o Meta exige `client_user_agent`;
 *     sem ele caímos em "system_generated" pra o evento não ser recusado — a
 *     deduplicação com o pixel continua valendo por event_name + event_id)
 *   mudança registrada no CRM → "system_generated", no formato de evento de CRM
 */
function metaActionSource(input: LeadConversionInput): "website" | "system_generated" {
  return input.origem === "site" && input.clientUserAgent?.trim() ? "website" : "system_generated";
}

/** Cidade/UF no formato do Meta: minúsculas, sem acento, espaço ou pontuação. */
function normalizarLocal(v: string | null | undefined): string | null {
  const n = (v ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return n || null;
}

/**
 * Monta o `fbc` no ÚNICO formato que a Conversions API aceita:
 * `fb.<subdomainIndex>.<creationTime_ms>.<fbclid>`.
 *
 * O fbclid cru é silenciosamente descartado pelo Meta — mandar ele direto
 * (como estava antes) equivale a não mandar correspondência nenhuma, logo na
 * origem em que ela mais importa: tráfego pago de Meta.
 *
 * O ideal é o cookie `_fbc` que o fbevents escreveu, porque carrega o
 * timestamp real do clique. Quando ele não chega — in-app browser do
 * Instagram/Facebook descarta cookies, que é justamente o navegador desse
 * tráfego — reconstruímos com o horário do evento. O timestamp aproximado
 * degrada um pouco a janela de atribuição, mas é muito melhor que perder o
 * identificador inteiro.
 *
 * `subdomainIndex` = 1 para `www.credios.com.br` (regra do Meta: conta os
 * pontos do domínio a partir do topo, sem o TLD).
 */
function buildFbc(
  cookieFbc: string | null | undefined,
  fbclid: string | null | undefined,
  eventTime: Date,
): string | null {
  const fromCookie = cookieFbc?.trim();
  if (fromCookie) return fromCookie;
  const id = fbclid?.trim();
  if (!id) return null;
  return `fb.1.${eventTime.getTime()}.${id}`;
}

export const metaCapiAdapter: CapiAdapter = {
  platform: "meta",

  isEnabled(): boolean {
    return Boolean(process.env.META_PIXEL_ID && process.env.META_ACCESS_TOKEN);
  },

  async send(input: LeadConversionInput): Promise<CapiResult> {
    if (!this.isEnabled()) {
      return { ok: false, platform: "meta", error: "not configured", skipped: true };
    }

    const pixelId = process.env.META_PIXEL_ID!;
    const accessToken = process.env.META_ACCESS_TOKEN!;
    const testCode = process.env.META_TEST_EVENT_CODE;

    const userData: Record<string, string> = {};
    const emailHash = hashEmail(input.email);
    const phoneHash = hashPhone(input.phone);
    const firstNameHash = hashName(input.firstName ?? null);
    const cityHash = hashName(normalizarLocal(input.city));
    const stateHash = hashName(normalizarLocal(input.state));
    if (emailHash) userData.em = emailHash;
    if (phoneHash) userData.ph = phoneHash;
    if (firstNameHash) userData.fn = firstNameHash;
    if (cityHash) userData.ct = cityHash;
    if (stateHash) userData.st = stateHash;
    // fbc/fbp vão CRUS — o Meta rejeita esses dois hasheados (são
    // identificadores dele, não PII nossa).
    const fbc = buildFbc(input.fbc, input.fbclid, input.eventTime);
    if (fbc) userData.fbc = fbc;
    const fbp = input.fbp?.trim();
    if (fbp) userData.fbp = fbp;

    // Sem nenhum sinal de identificação → Meta rejeita.
    if (Object.keys(userData).length === 0) {
      return {
        ok: false,
        platform: "meta",
        error: "no user identifiers (email/phone/fbclid)",
        skipped: true,
      };
    }

    userData.country = sha256Hex("br");
    if (input.externalId) userData.external_id = sha256Hex(input.externalId);

    const actionSource = metaActionSource(input);
    if (actionSource === "website") {
      userData.client_user_agent = input.clientUserAgent!.trim();
      const ip = input.clientIp?.trim();
      if (ip) userData.client_ip_address = ip;
    }

    const customData: Record<string, unknown> = {};
    if (input.value != null) {
      customData.currency = input.currency;
      customData.value = input.value;
    }
    if (input.origem === "crm") {
      customData.event_source = "crm";
      customData.lead_event_source = "Credios CRM";
    }

    const payload: Record<string, unknown> = {
      data: [
        {
          event_name: input.event,
          event_time: Math.floor(input.eventTime.getTime() / 1000),
          event_id: input.eventId,
          action_source: actionSource,
          ...(actionSource === "website" && input.eventSourceUrl
            ? { event_source_url: input.eventSourceUrl }
            : {}),
          user_data: userData,
          ...(Object.keys(customData).length > 0 ? { custom_data: customData } : {}),
        },
      ],
    };
    if (testCode) payload.test_event_code = testCode;

    try {
      const res = await fetch(
        `https://graph.facebook.com/${META_API_VERSION}/${pixelId}/events?access_token=${encodeURIComponent(accessToken)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        return {
          ok: false,
          platform: "meta",
          error: `HTTP ${res.status} ${body.slice(0, 200)}`,
        };
      }
      return { ok: true, platform: "meta", eventId: input.eventId };
    } catch (err) {
      return {
        ok: false,
        platform: "meta",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  },
};
