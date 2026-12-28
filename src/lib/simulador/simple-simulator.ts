// ═══════════════════════════════════════════════════════════
// IOF fixo da proposta em faixa (faixa.ts). O simulador simplificado que
// morava aqui (SAC × Price, portado do site) saiu em 2026-10-28 sem uso;
// volta pelo git se precisar.
// ═══════════════════════════════════════════════════════════

// IOF fixo no teto anual: adicional de 0,38% + 0,0082% a.d. × 365 dias ≈ 3,38%
// (convenção compartilhada com o site). Vale para pessoa física e jurídica:
// Decreto 6.306/2007, art. 7º, § 15, na redação do Decreto 12.499/2025. Os
// 3,95% de PJ, usados até 28/12/2026, vinham do Decreto 12.466, revogado.
export const IOF_RATE = 0.0338;
