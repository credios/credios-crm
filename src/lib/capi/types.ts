// ============================================================================
// CAPI (Conversions API) — tipos compartilhados
// ============================================================================

import type { EventoMeta } from "./regras";

export type LeadConversionInput = {
  event: EventoMeta;
  eventTime: Date;
  /** Mesmo id do pixel quando o evento também sai do navegador (deduplicação). */
  eventId: string;
  /** "site" = ação do visitante no site; "crm" = mudança registrada no CRM. */
  origem: "site" | "crm";
  email: string | null;
  phone: string | null;
  firstName?: string | null;
  city?: string | null;
  state?: string | null;
  /** Id do lead (enviado hasheado). */
  externalId?: string | null;
  /** Valor da FAIXA, em reais. Nunca o valor real do imóvel, renda ou comissão. */
  value: number | null;
  currency: string;
  fbclid?: string | null;
  /** Cookies do Pixel, crus. `fbc` é reconstruído do fbclid quando vazio. */
  fbp?: string | null;
  fbc?: string | null;
  eventSourceUrl?: string | null;
  clientIp?: string | null;
  clientUserAgent?: string | null;
};

export type CapiResult =
  | { ok: true; platform: string; eventId: string }
  | { ok: false; platform: string; error: string; skipped?: boolean };

export interface CapiAdapter {
  readonly platform: string;
  isEnabled(): boolean;
  send(input: LeadConversionInput): Promise<CapiResult>;
}
