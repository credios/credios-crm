/**
 * Tempo relativo curto e o sinal de atraso do lead, para a lista, o kanban e os
 * cartões do celular (plano de design, 3.4 e 5.9).
 *
 * "há 12 min", "há 3 h", "há 3 dias" — e a forma compacta "há 3 d" da coluna
 * Criado, que mede 84 px. O `formatRelative` do date-fns ("cerca de 3 horas",
 * "mais de 1 ano") não cabe numa célula de uma linha.
 */

const MIN = 60_000;
const HORA = 3_600_000;
const DIA = 86_400_000;

/** Passou disto sem contato, o lead está esfriando (mesmo limite de `isEsfriando`). */
export const DIAS_PARA_ESFRIAR = 5;

type Instante = Date | string | number | null | undefined;

function paraMs(valor: Instante): number | null {
  if (valor == null || valor === "") return null;
  const ms = valor instanceof Date ? valor.getTime() : new Date(valor).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function tempoRelativo(
  valor: Instante,
  opcoes: { compacto?: boolean; agora?: number } = {},
): string {
  const ms = paraMs(valor);
  if (ms === null) return "";
  const dif = Math.max(0, (opcoes.agora ?? Date.now()) - ms);

  if (dif < MIN) return "agora";
  if (dif < HORA) return `há ${Math.floor(dif / MIN)} min`;
  if (dif < DIA) return `há ${Math.floor(dif / HORA)} h`;

  const dias = Math.floor(dif / DIA);
  if (dias < 30) {
    return opcoes.compacto ? `há ${dias} d` : `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
  }
  if (dias < 365) {
    const meses = Math.floor(dias / 30);
    return opcoes.compacto ? `há ${meses} m` : `há ${meses} ${meses === 1 ? "mês" : "meses"}`;
  }
  const anos = Math.floor(dias / 365);
  return opcoes.compacto ? `há ${anos} a` : `há ${anos} ${anos === 1 ? "ano" : "anos"}`;
}

export type AtrasoLead =
  | { tipo: "primeiro_contato"; motivo: string; texto: string }
  | { tipo: "sem_contato"; dias: number; motivo: string; texto: string };

/**
 * O lead está atrasado? Um sinal só, não três:
 *  - primeiro contato: lead atribuído, sem nenhuma interação, há mais de 30 min
 *    em horário comercial (alerta de SLA ativo);
 *  - sem contato: último contato há mais de 5 dias.
 * Lead encerrado nunca está atrasado: não há o que cobrar.
 */
export function atrasoDoLead(
  lead: { slaAtrasado?: boolean; ultimoContato: Instante },
  opcoes: { encerrado?: boolean; agora?: number } = {},
): AtrasoLead | null {
  if (opcoes.encerrado) return null;
  if (lead.slaAtrasado) {
    return {
      tipo: "primeiro_contato",
      motivo: "Primeiro contato atrasado: faz mais de 30 minutos que o lead chegou sem retorno.",
      texto: "1º contato atrasado",
    };
  }
  const ms = paraMs(lead.ultimoContato);
  if (ms === null) return null;
  const dif = (opcoes.agora ?? Date.now()) - ms;
  if (dif <= DIAS_PARA_ESFRIAR * DIA) return null;
  const dias = Math.floor(dif / DIA);
  return {
    tipo: "sem_contato",
    dias,
    motivo: `Sem contato há ${dias} dias.`,
    texto: `${dias} dias sem contato`,
  };
}

/** Texto da linha de contato: o atraso quando há, senão o tempo desde o último contato. */
export function textoDeContato(
  lead: { slaAtrasado?: boolean; ultimoContato: Instante },
  opcoes: { encerrado?: boolean; agora?: number } = {},
): { texto: string; atraso: AtrasoLead | null } {
  const atraso = atrasoDoLead(lead, opcoes);
  if (atraso) return { texto: atraso.texto, atraso };
  const relativo = tempoRelativo(lead.ultimoContato, { agora: opcoes.agora });
  return { texto: relativo || "sem contato", atraso: null };
}
