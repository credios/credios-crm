// Textos de recusa ao cliente. Puro. Regra do owner (24/12/2026): sem dizer o
// motivo (LGPD), salvo quando ele é objetivo — localização, tipo de imóvel e
// saldo devedor a partir de metade do valor do imóvel.

import { saldoForaDaPolitica } from "@/lib/politica-credito";

type CasoRecusado = {
  motivoDesqualificacao: string | null;
  saldoDevedorCentavos: number | null;
  valorImovelCentavos: number | null;
};

/** O motivo, só quando podemos dizer. Completa "não vamos conseguir seguir com ele: …". */
export function motivoQuePodemosDizer(l: CasoRecusado): string | null {
  const m = l.motivoDesqualificacao ?? "";
  if (/^localiza/i.test(m)) return "hoje não atendemos a região do seu imóvel";
  if (/^im[óo]vel n[ãa]o atende/i.test(m)) {
    return "o imóvel informado não está entre os que aceitamos hoje como garantia";
  }
  if (
    /ltv|saldo/i.test(m) &&
    l.saldoDevedorCentavos != null &&
    l.valorImovelCentavos != null &&
    saldoForaDaPolitica(l.saldoDevedorCentavos, l.valorImovelCentavos)
  ) {
    return "hoje só seguimos quando o saldo devedor do imóvel é menor que a metade do valor dele";
  }
  return null;
}

/** Corpo da recusa, igual no WhatsApp e no e-mail. */
export function fraseRecusa(l: CasoRecusado): string {
  const motivo = motivoQuePodemosDizer(l);
  return `A nossa equipe avaliou o seu pedido com atenção e, neste momento, não vamos conseguir seguir com ele${motivo ? `: ${motivo}` : ""}.`;
}

export const FRASE_VOLTA =
  "Se algo mudar, ou se você tiver outro imóvel, é só me responder por aqui que uma pessoa da equipe olha o seu caso de novo.";

/** Mensagem de WhatsApp. */
export function msgRecusa(
  primeiroNome: string,
  l: CasoRecusado,
  opts: { tinhaReuniao?: boolean } = {},
): string {
  return [
    `Oi${primeiroNome ? `, ${primeiroNome}` : ""}! Aqui é a Heloísa, assistente virtual da Credios. Obrigada por confiar o seu pedido à gente.`,
    `${fraseRecusa(l)}${opts.tinhaReuniao ? " A conversa que estava marcada já foi cancelada, então você não precisa fazer nada." : ""}`,
    `${FRASE_VOLTA} Um abraço!`,
  ].join("\n\n");
}
