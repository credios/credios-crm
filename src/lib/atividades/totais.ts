import type { AtividadesKpi, AtividadeTipo } from "./types";

/** Soma dos números de todos os consultores, por tipo de atividade. */
export function totaisDaEquipe(kpis: AtividadesKpi[]): {
  total: number;
  porTipo: Partial<Record<AtividadeTipo, number>>;
} {
  const porTipo: Partial<Record<AtividadeTipo, number>> = {};
  let total = 0;
  for (const k of kpis) {
    total += k.total;
    for (const [tipo, count] of Object.entries(k.porTipo)) {
      porTipo[tipo as AtividadeTipo] = (porTipo[tipo as AtividadeTipo] ?? 0) + (count ?? 0);
    }
  }
  return { total, porTipo };
}
