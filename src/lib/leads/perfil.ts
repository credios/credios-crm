// Perfil do lead de CGI (plano da campanha Meta Ads, 29/11/2026).
// Decide quem atende e o prazo do primeiro toque. Puro — testável.
//
//   A1 — pedido ≥ R$ 500 mil com imóvel ≥ R$ 1 mi, OU imóvel ≥ R$ 2 mi.
//   A2 — os demais com imóvel ≥ R$ 1 mi.
//   padrao — imóvel abaixo de R$ 1 mi (ou sem valor informado).
//
// Produto diferente de CGI não tem perfil (null).

export type PerfilLead = "A1" | "A2" | "padrao";

export const PERFIL_A_IMOVEL_CENTAVOS = 100_000_000; // R$ 1 mi
export const PERFIL_A1_CREDITO_CENTAVOS = 50_000_000; // R$ 500 mil
export const PERFIL_A1_IMOVEL_CENTAVOS = 200_000_000; // R$ 2 mi

/** Prazo do primeiro toque humano do Perfil A, em minutos de horário comercial. */
export const SLA_PERFIL_A_MINUTOS_UTEIS = 15;

export function calcularPerfil(lead: {
  produto?: string | null;
  valorImovelCentavos?: number | null;
  valorCreditoCentavos?: number | null;
}): PerfilLead | null {
  if ((lead.produto ?? "CGI") !== "CGI") return null;
  const imovel = lead.valorImovelCentavos ?? 0;
  const credito = lead.valorCreditoCentavos ?? 0;
  if (imovel >= PERFIL_A1_IMOVEL_CENTAVOS) return "A1";
  if (imovel >= PERFIL_A_IMOVEL_CENTAVOS) {
    return credito >= PERFIL_A1_CREDITO_CENTAVOS ? "A1" : "A2";
  }
  return "padrao";
}

export function ehPerfilA(perfil: string | null | undefined): perfil is "A1" | "A2" {
  return perfil === "A1" || perfil === "A2";
}
