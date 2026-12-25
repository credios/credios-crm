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
};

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
