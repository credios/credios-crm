// Abrir o registro de uma reunião a partir de qualquer tela: quem escuta é
// `PendenciasReuniao` (sempre montado no layout do CRM).

export const EVENTO_REGISTRAR_REUNIAO = "crm:reuniao:registrar";

export type ReuniaoParaRegistrar = {
  reuniaoId: string;
  leadId: string;
  leadNome: string;
  leadWhatsapp: string | null;
  /** "hoje às 10h". */
  quando: string;
  /** Quem registra pode abrir a ficha deste cliente. */
  abreFicha?: boolean;
  /** Aconteceu antes da hora marcada: a tela já pede o resumo. */
  antecipada?: boolean;
};

/** Reunião marcada que ainda não terminou: dá para mudar o horário. */
export type ReuniaoMarcada = ReuniaoParaRegistrar & {
  /** Horário marcado (ISO). */
  inicio: string;
};

/** Quem escuta é `MudarHorarioReuniao`, também montado no layout. */
export const EVENTO_MUDAR_HORARIO = "crm:reuniao:mudar-horario";

export function abrirMudarHorario(r: ReuniaoMarcada): void {
  window.dispatchEvent(new CustomEvent(EVENTO_MUDAR_HORARIO, { detail: r }));
}

export function abrirRegistroDaReuniao(r: ReuniaoParaRegistrar): void {
  window.dispatchEvent(new CustomEvent(EVENTO_REGISTRAR_REUNIAO, { detail: r }));
}

/**
 * O servidor recusou a mudança porque a reunião do lead não foi registrada?
 * Abre o registro e devolve `true` (a tela não mostra outro erro).
 */
export function tratarLeadCongelado(json: unknown): boolean {
  const j = (json ?? {}) as { code?: unknown; reuniao?: ReuniaoParaRegistrar };
  if (j.code !== "reuniao_sem_registro" || !j.reuniao) return false;
  abrirRegistroDaReuniao(j.reuniao);
  return true;
}
