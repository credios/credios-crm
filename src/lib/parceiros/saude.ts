/**
 * Saúde do parceiro ativo, calculada pelas datas (plano de 04/12/2026, 5.2).
 * Ninguém marca à mão: inatividade é fato. Puro — testado em
 * tests/parceiros-carteira.test.ts.
 */
export type Saude = "novo" | "produtivo" | "esfriando" | "inativo";

export const SAUDE_ROTULO: Record<Saude, string> = {
  novo: "Novo",
  produtivo: "Produtivo",
  esfriando: "Esfriando",
  inativo: "Inativo",
};

export const SAUDE_TOM: Record<Saude, "info" | "success" | "warning" | "neutral"> = {
  novo: "info",
  produtivo: "success",
  esfriando: "warning",
  inativo: "neutral",
};

const DIA = 24 * 60 * 60 * 1000;

export function saudeDoParceiro(p: {
  status: string;
  ativoEm: Date | string | null;
  ultimaIndicacao: Date | string | null;
  agora?: Date;
}): Saude | null {
  if (p.status !== "ativo") return null;
  const agora = (p.agora ?? new Date()).getTime();
  const dias = (d: Date | string) => (agora - new Date(d).getTime()) / DIA;
  if (!p.ultimaIndicacao) {
    return p.ativoEm && dias(p.ativoEm) < 30 ? "novo" : "inativo";
  }
  const d = dias(p.ultimaIndicacao);
  if (d <= 60) return "produtivo";
  if (d <= 120) return "esfriando";
  return "inativo";
}

/** Dias inteiros desde a data (para "há N dias sem indicar"). */
export function diasDesde(d: Date | string | null, agora = new Date()): number | null {
  if (!d) return null;
  return Math.max(0, Math.floor((agora.getTime() - new Date(d).getTime()) / DIA));
}
