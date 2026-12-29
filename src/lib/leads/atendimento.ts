// O que a tela de sucesso do site precisa saber sobre quem vai atender um
// lead AA, A ou B: o consultor (primeiro nome) e quando ele fala. O perfil não
// vai junto: a resposta chega ao navegador do cliente e ele traz o score.

import { eq } from "drizzle-orm";

import { users } from "../../../db/schema";
import { consultorAgendaEmail } from "@/lib/agenda/prequal";
import { db } from "@/lib/db";
import { dentroHorarioComercial, obterHoraBrt } from "@/lib/horario-comercial";
import { consultorDeCobertura } from "@/lib/routing/cobertura";

import { temDonoNaEntrada } from "./perfil";

export type Atendimento = {
  consultor: string;
  quando: "hoje" | "proximo_dia_util";
};

/** Ainda dá pra falar hoje? (dentro do expediente, ou antes de ele começar). */
export function quandoFalaremos(agora: Date = new Date()): Atendimento["quando"] {
  if (dentroHorarioComercial(agora)) return "hoje";
  const { hora } = obterHoraBrt(agora);
  if (hora < 8 && dentroHorarioComercial(new Date(agora.getTime() + (9 - hora) * 3_600_000))) {
    return "hoje";
  }
  return "proximo_dia_util";
}

export async function atendimentoDoLead(lead: {
  perfilLead: string | null;
  consultorId: string | null;
  valorCreditoCentavos: number | null;
}): Promise<Atendimento | null> {
  if (!temDonoNaEntrada(lead.perfilLead)) return null;
  const filtro = lead.consultorId
    ? eq(users.id, lead.consultorId)
    : eq(users.email, consultorAgendaEmail(lead.valorCreditoCentavos));
  const u =
    (await consultorDeCobertura()) ??
    (await db.select({ nome: users.nome }).from(users).where(filtro).limit(1))[0];
  if (!u) return null;
  return { consultor: u.nome.split(/\s+/)[0] ?? u.nome, quando: quandoFalaremos() };
}
