// Regra de conversão de mídia (plano da campanha Meta Ads, 29/11/2026).
// FONTE ÚNICA: navegador (via resposta do webhook) e Conversions API obedecem
// ao que sai daqui. Puro — testável.
//
// O que decide um evento é o IMÓVEL (tipo e valor) e o que a pessoa fez. Score,
// renda, valor do crédito e pré-qualificação não decidem nem viajam: a Meta
// proíbe eventos baseados neles, mesmo sem mandar o número (owner, 29/12/2026;
// facebook.com/business/help/361948878201809). Por isso esta régua não usa o
// perfil do CRM, que tem score e crédito.
//
// Valor por faixa do imóvel declarado (nunca o valor real):
//   < R$ 500 mil .......... sem valor
//   R$ 500 – 900 mil ...... 200 (sem `Lead`)
//   R$ 900 mil – 1,5 mi ... 500
//   R$ 1,5 – 4 mi ......... 1.000
//   ≥ R$ 4 mi ............. 1.500 (teto)

import { IMOVEL_ATIPICO_CENTAVOS, type ValoresSuspeitos } from "@/lib/leads/valores-suspeitos";
import {
  imovelResidencial,
  PERFIL_A_IMOVEL_CENTAVOS,
  PERFIL_AA_IMOVEL_CENTAVOS,
} from "@/lib/leads/perfil";
import { dividaLoteadoraConfirmada } from "@/lib/sdr/qualificacao";

/** Nomes dos eventos enviados à Meta. Neutros de propósito: nada de indicador
 *  financeiro no nome (a Meta bloqueia desde set/2025). */
export type EventoMeta =
  | "PartialLead"
  | "SimDone"
  | "Lead"
  | "Schedule"
  | "MeetingDone"
  | "SubmitApplication"
  | "InNegotiation"
  | "Purchase";

/** Multiplicador do valor da faixa por etapa (chance de fechar em cada uma). */
export const MULTIPLICADOR_ETAPA: Record<EventoMeta, number | null> = {
  PartialLead: null,
  SimDone: null,
  Lead: 1,
  Schedule: 2,
  MeetingDone: 6,
  SubmitApplication: 8,
  InNegotiation: 14,
  Purchase: 40,
};

const FAIXA_PISO_REAIS = 200;

export function valorFaixaReais(valorImovelCentavos: number | null | undefined): number | null {
  const v = valorImovelCentavos ?? 0;
  if (v < 50_000_000) return null;
  if (v < PERFIL_A_IMOVEL_CENTAVOS) return FAIXA_PISO_REAIS;
  if (v < PERFIL_AA_IMOVEL_CENTAVOS) return 500;
  if (v < 400_000_000) return 1_000;
  return 1_500;
}

/** Valor do evento em reais. Purchase nunca sai sem valor. */
export function valorDoEvento(
  evento: EventoMeta,
  valorImovelCentavos: number | null | undefined,
): number | null {
  const mult = MULTIPLICADOR_ETAPA[evento];
  if (mult == null) return null;
  const base = valorFaixaReais(valorImovelCentavos) ?? (evento === "Purchase" ? FAIXA_PISO_REAIS : null);
  return base == null ? null : base * mult;
}

const semAcento = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Imóvel fora da política: rural, terreno fora de condomínio, ou lote com dívida na loteadora. */
export function imovelForaDaPolitica(
  tipoImovel: string | null | undefined,
  detalhes?: string | null,
): boolean {
  const tipo = semAcento(tipoImovel ?? "");
  if (/rural|sitio|fazenda|chacara/.test(tipo)) return true;
  if (/terreno|lote/.test(tipo) && dividaLoteadoraConfirmada(detalhes) === "sim") return true;
  if (/terreno|lote/.test(tipo)) return !/condominio/.test(`${tipo} ${semAcento(detalhes ?? "")}`);
  return false;
}

/**
 * Valor de imóvel que parece digitado errado e ninguém confirmou ainda (caso
 * real: R$ 420 mil declarados como R$ 40 milhões, dez/2026). Enquanto for assim
 * o `Lead` não sai e nenhum evento leva valor; quando a pessoa ou a equipe
 * confirma, `liberarLeadSegurado` manda o que ficou parado.
 */
export function imovelAConferir(lead: {
  valorImovelCentavos?: number | null;
  valoresRevisadoEm?: Date | null;
  valoresRevisadoAcao?: string | null;
  valoresSuspeitos?: unknown;
}): boolean {
  if ((lead.valorImovelCentavos ?? 0) < IMOVEL_ATIPICO_CENTAVOS) return false;
  if (!lead.valoresRevisadoEm) return true;
  // Corrigir só a renda (por exemplo) não confirma o imóvel.
  const soCorrigiu =
    lead.valoresRevisadoAcao === "dividido_por_1000" || lead.valoresRevisadoAcao === "corrigido";
  return soCorrigiu && !(lead.valoresSuspeitos as ValoresSuspeitos | null)?.campos.imovel;
}

export type LeadParaMidia = {
  produto?: string | null;
  status?: string | null;
  valorImovelCentavos?: number | null;
  /** Equipe conferiu os valores (banner da ficha ou relatórios). */
  valoresRevisadoEm?: Date | null;
  valoresRevisadoAcao?: string | null;
  valoresSuspeitos?: unknown;
  tipoImovel?: string | null;
  tipoImovelDetalhes?: string | null;
};

export type DecisaoMidia = {
  /** Dispara `Lead` (o evento que a campanha otimiza)? */
  lead: boolean;
  /** Valor em reais da faixa, ou null. */
  valor: number | null;
};

/**
 * `Lead`: imóvel residencial a partir de R$ 900 mil. Terreno só depois de
 * confirmado dentro de condomínio; valor a conferir espera a confirmação
 * (`clienteConfirmou` = confirmou pelo WhatsApp). Nos dois casos
 * `liberarLeadSegurado` manda o que ficou parado.
 */
export function decidirMidia(
  lead: LeadParaMidia,
  { clienteConfirmou = false }: { clienteConfirmou?: boolean } = {},
): DecisaoMidia {
  const liberaLead =
    (lead.produto ?? "CGI") === "CGI" &&
    lead.status !== "desqualificado" &&
    (lead.valorImovelCentavos ?? 0) >= PERFIL_A_IMOVEL_CENTAVOS &&
    imovelResidencial(lead.tipoImovel, lead.tipoImovelDetalhes) &&
    (clienteConfirmou || !imovelAConferir(lead));
  return { lead: liberaLead, valor: liberaLead ? valorFaixaReais(lead.valorImovelCentavos) : null };
}

/** O `Lead` pode estar parado à espera de uma resposta sobre o imóvel? */
export function leadSegurado(lead: LeadParaMidia): boolean {
  return imovelAConferir(lead) || !imovelResidencial(lead.tipoImovel, lead.tipoImovelDetalhes);
}
