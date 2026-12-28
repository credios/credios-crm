// Datas e nomes da caixa de entrada do WhatsApp, sempre no horário de Brasília.

import type { ParceiroDaConversa } from "@/lib/whatsapp/inbox/tipos";

const TZ = "America/Sao_Paulo";

const fmtHora = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const fmtDia = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
const fmtDiaAno = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const fmtSemana = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long" });
const fmtChaveDia = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "2026-12-04" no horário de Brasília (para agrupar por dia). */
export function diaDe(iso: string | Date): string {
  return fmtChaveDia.format(new Date(iso));
}

function diasAtras(iso: string, agora: Date): number {
  const a = Date.parse(`${diaDe(agora)}T00:00:00Z`);
  const b = Date.parse(`${diaDe(iso)}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

export function hora(iso: string): string {
  return fmtHora.format(new Date(iso));
}

/** Hora (hoje), "Ontem", dia da semana (até 6 dias) ou a data — como na lista do WhatsApp. */
export function quandoCurto(iso: string, agora: Date = new Date()): string {
  const d = diasAtras(iso, agora);
  if (d <= 0) return hora(iso);
  if (d === 1) return "Ontem";
  if (d < 7) {
    const s = fmtSemana.format(new Date(iso));
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return fmtDia.format(new Date(iso));
}

/** Separador de dia dentro da conversa. */
export function rotuloDia(iso: string, agora: Date = new Date()): string {
  const d = diasAtras(iso, agora);
  if (d <= 0) return "Hoje";
  if (d === 1) return "Ontem";
  if (d < 7) {
    const s = fmtSemana.format(new Date(iso));
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return fmtDiaAno.format(new Date(iso));
}

/** "+55 47 99999-8888" para leitura. */
export function telefoneLegivel(digitos: string | null): string {
  if (!digitos) return "";
  if (digitos.length === 13 && digitos.startsWith("55")) {
    return `+55 ${digitos.slice(2, 4)} ${digitos.slice(4, 9)}-${digitos.slice(9)}`;
  }
  if (digitos.length === 12 && digitos.startsWith("55")) {
    return `+55 ${digitos.slice(2, 4)} ${digitos.slice(4, 8)}-${digitos.slice(8)}`;
  }
  // Sempre com DDI (o servidor já põe o 55 em lead salvo sem ele).
  return `+${digitos}`;
}

/** Iniciais para o avatar (letras do nome; sem nome, os 2 últimos dígitos). */
export function iniciais(nome: string): string {
  const palavras = nome
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!palavras.length) return "?";
  if (/^\d+$/.test(palavras.join(""))) return palavras.join("").slice(-2);
  const primeira = palavras[0]!.charAt(0);
  const ultima = palavras.length > 1 ? palavras[palavras.length - 1]!.charAt(0) : "";
  return (primeira + ultima).toUpperCase();
}

export type RotulosParceiro = {
  etapa: Record<ParceiroDaConversa["etapa"], string>;
  situacao: Record<ParceiroDaConversa["situacao"], string>;
};

/** "Parceiro" ou, sem cadastro ainda, "Quer ser parceiro". */
export function tipoDeParceiro(p: ParceiroDaConversa): string {
  return p.parceiroId ? "Parceiro" : "Quer ser parceiro";
}

/** "Com a equipe · Falta assinar o contrato". */
export function andamentoDoParceiro(p: ParceiroDaConversa, r: RotulosParceiro): string {
  return [r.situacao[p.situacao], r.etapa[p.etapa]].filter(Boolean).join(" · ");
}

/** Quanto falta para a janela de 24h fechar ("3h", "40 min"). */
export function faltaPara(iso: string, agora: Date = new Date()): string {
  const min = Math.max(0, Math.round((Date.parse(iso) - agora.getTime()) / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return `${h}h`;
}
