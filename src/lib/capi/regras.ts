// Regra de conversão de mídia (plano da campanha Meta Ads, 29/11/2026).
// FONTE ÚNICA: navegador (via resposta do webhook) e Conversions API obedecem
// ao que sai daqui. Puro — testável.
//
// Valor por faixa do imóvel declarado (nunca o valor real, renda ou score):
//   < R$ 500 mil ........ sem Lead, sem valor (só SimDone)
//   R$ 500 mil – 1 mi ... 200
//   R$ 1 – 2 mi ......... 500
//   R$ 2 – 4 mi ......... 1.000
//   ≥ R$ 4 mi ........... 1.500 (teto)

import { IMOVEL_ATIPICO_CENTAVOS, type ValoresSuspeitos } from "@/lib/leads/valores-suspeitos";
import { SCORE_MINIMO_REUNIAO, scoreLiberaConversao } from "@/lib/politica-credito";
import { dividaLoteadoraConfirmada } from "@/lib/sdr/qualificacao";
import { calcularPerfil, ehPerfilA } from "@/lib/leads/perfil";

/** Nomes dos eventos enviados à Meta. Neutros de propósito: nada de indicador
 *  financeiro no nome (a Meta bloqueia desde set/2025). */
export type EventoMeta =
  | "PartialLead"
  | "SimDone"
  | "Lead"
  | "LeadPlus"
  | "Schedule"
  | "QualifiedLead"
  | "MeetingDone"
  | "SubmitApplication"
  | "InNegotiation"
  | "Purchase";

/** Multiplicador do valor da faixa por etapa (chance de fechar em cada uma). */
export const MULTIPLICADOR_ETAPA: Record<EventoMeta, number | null> = {
  PartialLead: null,
  SimDone: null,
  Lead: 1,
  LeadPlus: 1,
  Schedule: 2,
  QualifiedLead: 3,
  MeetingDone: 6,
  SubmitApplication: 8,
  InNegotiation: 14,
  Purchase: 40,
};

const FAIXA_PISO_REAIS = 200;

export function valorFaixaReais(valorImovelCentavos: number | null | undefined): number | null {
  const v = valorImovelCentavos ?? 0;
  if (v < 50_000_000) return null;
  if (v < 100_000_000) return FAIXA_PISO_REAIS;
  if (v < 200_000_000) return 500;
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
  valorCreditoCentavos?: number | null;
  tipoImovel?: string | null;
  tipoImovelDetalhes?: string | null;
};

export type DecisaoMidia = {
  /** Dispara `Lead` (evento de otimização da Fase 1)? */
  lead: boolean;
  /** Dispara `LeadPlus` (Perfil A com score comprovado)? */
  leadPlus: boolean;
  /** Valor em reais da faixa, ou null. */
  valor: number | null;
};

/**
 * `Lead`: imóvel ≥ R$ 500 mil e score liberado (sem score = libera, como no
 * gate de sempre). `LeadPlus`: exige Perfil A, imóvel dentro da política e
 * score ≥ 650 CONHECIDO — é a única prova que a pessoa não digita.
 * Imóvel a conferir segura os dois; `clienteConfirmou` = confirmou pelo WhatsApp.
 */
export function decidirMidia(
  lead: LeadParaMidia,
  score: number | null,
  { clienteConfirmou = false }: { clienteConfirmou?: boolean } = {},
): DecisaoMidia {
  const elegivel =
    (lead.produto ?? "CGI") === "CGI" &&
    lead.status !== "desqualificado" &&
    (clienteConfirmou || !imovelAConferir(lead));
  const valor = elegivel ? valorFaixaReais(lead.valorImovelCentavos) : null;
  const liberaLead = valor != null && scoreLiberaConversao(score);
  const leadPlus =
    liberaLead &&
    ehPerfilA(calcularPerfil(lead)) &&
    !imovelForaDaPolitica(lead.tipoImovel, lead.tipoImovelDetalhes) &&
    score != null &&
    score >= SCORE_MINIMO_REUNIAO;
  return { lead: liberaLead, leadPlus, valor: liberaLead ? valor : null };
}
