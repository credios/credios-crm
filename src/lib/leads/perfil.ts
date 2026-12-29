// Perfil do lead de CGI (categorias do owner, 29/12/2026). Decide quem atende e
// o prazo do primeiro toque. Puro — testável.
//
//   AA — imóvel ≥ R$ 1,5 mi com crédito ≥ R$ 700 mil.
//   A  — imóvel ≥ R$ 900 mil com crédito ≥ R$ 300 mil.
//        Nos dois, só imóvel residencial (`imovelResidencial`).
//   O número é o score: 1 = 700 ou mais; 2 = de 600 a 699. Sem número = o score
//   ainda não foi consultado.
//   B  — tem os valores de A ou AA, mas o score é menor que 600 ou o imóvel não
//        é residencial (inclui terreno sem confirmação de que é em condomínio).
//   padrao — o resto. Não tem etiqueta.
//
// Produto diferente de CGI não tem perfil (null). `leads.perfil_lead` é coluna
// gerada com esta MESMA régua (migration 0069): mudou aqui, mude lá.
//
// O perfil é do CRM. O aviso à Meta tem regra própria (src/lib/capi/regras.ts),
// que não pode olhar score nem valor do crédito.

import { classeConfirmada, dividaLoteadoraConfirmada } from "@/lib/sdr/qualificacao";

export const PERFIS_A = ["AA1", "AA2", "AA", "A1", "A2", "A"] as const;
export type PerfilA = (typeof PERFIS_A)[number];
export type PerfilLead = PerfilA | "B" | "padrao";

/** Categoria sem o número do score. É o que as regras de roteamento comparam:
 *  na entrada do lead o score ainda não existe. */
export const FAMILIAS_PERFIL = ["AA", "A", "B", "padrao"] as const;
export type FamiliaPerfil = (typeof FAMILIAS_PERFIL)[number];

export const PERFIL_A_IMOVEL_CENTAVOS = 90_000_000; // R$ 900 mil
export const PERFIL_A_CREDITO_CENTAVOS = 30_000_000; // R$ 300 mil
export const PERFIL_AA_IMOVEL_CENTAVOS = 150_000_000; // R$ 1,5 mi
export const PERFIL_AA_CREDITO_CENTAVOS = 70_000_000; // R$ 700 mil
export const PERFIL_SCORE_1 = 700;
export const PERFIL_SCORE_2 = 600;

/** Prazo do primeiro toque humano do Perfil A, em minutos de horário comercial. */
export const SLA_PERFIL_A_MINUTOS_UTEIS = 15;

const semAcento = (s: string) =>
  s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Casa, apartamento ou terreno dentro de condomínio. O que o cliente confirmou
 * na conversa vale mais que o tipo do cadastro.
 */
export function imovelResidencial(
  tipoImovel: string | null | undefined,
  detalhes?: string | null,
): boolean {
  if (dividaLoteadoraConfirmada(detalhes) === "sim") return false;
  const classe = classeConfirmada(detalhes);
  if (classe) return classe === "residencial" || classe === "terreno_em_condominio";
  const tipo = semAcento(tipoImovel ?? "");
  if (/terreno|lote/.test(tipo)) {
    const texto = `${tipo} ${semAcento(detalhes ?? "")}`;
    return /condominio/.test(texto) && !/fora d[eo] condominio/.test(texto);
  }
  return /casa|apartamento/.test(tipo);
}

export type LeadParaPerfil = {
  produto?: string | null;
  valorImovelCentavos?: number | null;
  valorCreditoCentavos?: number | null;
  tipoImovel?: string | null;
  tipoImovelDetalhes?: string | null;
  scoreCredito?: number | null;
};

export function calcularPerfil(lead: LeadParaPerfil): PerfilLead | null {
  if ((lead.produto ?? "CGI") !== "CGI") return null;
  const imovel = lead.valorImovelCentavos ?? 0;
  const credito = lead.valorCreditoCentavos ?? 0;
  if (imovel < PERFIL_A_IMOVEL_CENTAVOS || credito < PERFIL_A_CREDITO_CENTAVOS) return "padrao";
  if (!imovelResidencial(lead.tipoImovel, lead.tipoImovelDetalhes)) return "B";
  const score = lead.scoreCredito ?? null;
  if (score != null && score < PERFIL_SCORE_2) return "B";
  const familia =
    imovel >= PERFIL_AA_IMOVEL_CENTAVOS && credito >= PERFIL_AA_CREDITO_CENTAVOS ? "AA" : "A";
  if (score == null) return familia;
  return `${familia}${score >= PERFIL_SCORE_1 ? 1 : 2}`;
}

/** Perfil A ou AA, com ou sem score. B não é. */
export function ehPerfilA(perfil: string | null | undefined): perfil is PerfilA {
  return (PERFIS_A as readonly string[]).includes(perfil ?? "");
}

export function familiaPerfil(perfil: PerfilLead): FamiliaPerfil {
  if (perfil === "B" || perfil === "padrao") return perfil;
  return perfil.startsWith("AA") ? "AA" : "A";
}

/** Já entra com consultor, sem esperar a qualificação: A, AA e B. */
export function temDonoNaEntrada(perfil: string | null | undefined): boolean {
  return ehPerfilA(perfil) || perfil === "B";
}

/** Condição SQL do Perfil A; `coluna` já com o alias da tabela. Só A e AA
 *  começam com "A" (os outros valores são 'B' e 'padrao'). */
export const sqlEhPerfilA = (coluna: string) => `COALESCE(${coluna}, '') LIKE 'A%'`;
