import { eq } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { dentroHorarioComercial } from "@/lib/horario-comercial";
import { quemFala } from "@/lib/leads/numero-consultor";
import { avisarPromessa } from "@/lib/promessas/avisar";
import { rotuloPromessa } from "@/lib/promessas/hora";
import { abrirPromessa, promessaAberta } from "@/lib/promessas/registrar";
import type { MotivoPromessa } from "@/lib/promessas/regras";
import { comArtigo, fraseNaSala, frasePromessa, maiuscula, type PromessaDita } from "@/lib/promessas/texto";
import { consultorDeCobertura } from "@/lib/routing/cobertura";
import { consultorDoLead, consultorParaLead, type ConsultorSel } from "@/lib/sdr/fluxo";
import { isSystemTerminal } from "@/lib/status/canonical";

// "Quem vai falar com você é o Rodrigo, hoje até as 15h, por este número": o
// ponto único em que a Heloísa passa o cliente para uma pessoa. Garante o
// consultor, grava a hora (src/lib/promessas/) e devolve a frase pronta. Sem
// hora gravada, a frase sai sem hora — nunca prometemos o que não cobramos.

type Lead = typeof leads.$inferSelect;

export type ContatoPrometido = {
  lead: Lead;
  consultor: ConsultorSel | null;
  situacao: PromessaDita["situacao"] | "sem_hora";
  /** O que dizer ao cliente. */
  frase: string;
  /** Resumo para o e-mail da equipe. */
  ouviu: string;
};

export async function prometerContato(
  lead: Lead,
  p: {
    motivo: MotivoPromessa;
    assunto?: string | null;
    /** Horário que o cliente pediu ("AAAA-MM-DDTHH:MM"). */
    pedido?: string | null;
    /** Motivo na timeline quando o lead ainda não tinha dono. */
    atribuirPor?: string;
    /** Só lembra a equipe: nada é dito ao cliente. */
    silenciosa?: boolean;
  },
): Promise<ContatoPrometido> {
  const agora = new Date();
  // Lead encerrado: qualquer outro motivo seria cancelado na conferência.
  const motivo: MotivoPromessa =
    isSystemTerminal(lead.status) && p.motivo !== "na_sala" && p.motivo !== "resposta_pendente"
      ? "voltou_a_escrever"
      : p.motivo;
  const consultor =
    (await consultorDeCobertura()) ??
    (lead.consultorId ? await consultorDoLead(lead.consultorId) : null) ??
    (await consultorParaLead(lead));

  // Quem o cliente ouviu que vai falar com ele passa a cuidar do lead.
  if (consultor && !lead.consultorId && !p.silenciosa) {
    await db
      .update(leads)
      .set({ consultorId: consultor.id, atribuidoEm: lead.atribuidoEm ?? agora })
      .where(eq(leads.id, lead.id));
    await db.insert(interacoes).values({
      leadId: lead.id,
      autorId: null,
      tipo: "mudanca_atribuicao",
      conteudo: `Atribuído a ${consultor.nome} pela Heloísa (${p.atribuirPor ?? "contato prometido ao cliente"}).`,
      metadata: { canal: "whatsapp_ia", consultorId: consultor.id, automatico: true } as never,
    });
    lead = { ...lead, consultorId: consultor.id };
  }

  const dita = await abrirPromessa({
    leadId: lead.id,
    consultor,
    motivo,
    assunto: p.assunto,
    pedido: p.pedido,
    silenciosa: p.silenciosa,
    agora,
  });

  if (p.motivo === "na_sala") {
    const jaAvisado = dita?.situacao === "mantida";
    if (dita && !jaAvisado) {
      const aberta = await promessaAberta(lead.id);
      if (aberta) await avisarPromessa(aberta, "na_sala", agora).catch(() => {});
    }
    return {
      lead,
      consultor,
      situacao: dita?.situacao ?? "sem_hora",
      frase: fraseNaSala(consultor && dita ? quemFala(consultor) : null, jaAvisado),
      ouviu: jaAvisado
        ? "O cliente continua esperando na chamada; a Heloísa disse que você já foi avisado."
        : dita
          ? "A Heloísa pediu desculpas e disse que você retorna em até 10 minutos."
          : "A Heloísa pediu desculpas e disse que avisou a equipe com urgência.",
    };
  }

  if (!dita) {
    const quem = consultor ? maiuscula(comArtigo(quemFala(consultor))) : "Nossa equipe";
    return {
      lead,
      consultor,
      situacao: "sem_hora",
      frase: `${quem} vai falar com você ${
        dentroHorarioComercial() ? "em breve" : "assim que o nosso atendimento abrir, de segunda a sexta, das 8h às 18h"
      }.`,
      ouviu: "A Heloísa disse ao cliente que você vai falar com ele.",
    };
  }
  return {
    lead,
    consultor,
    situacao: dita.situacao,
    frase: frasePromessa(dita, agora),
    ouviu:
      dita.situacao === "atrasada"
        ? "A hora combinada com o cliente já passou; a Heloísa pediu desculpas e disse que avisou você de novo."
        : `A Heloísa disse ao cliente que você fala com ele ${rotuloPromessa(dita.para, agora, dita.pedida)}.`,
  };
}

/** O que já foi combinado com o cliente, para o contexto da Heloísa. */
export async function contatoCombinado(leadId: string): Promise<string | null> {
  const p = await promessaAberta(leadId);
  if (!p || !p.ditaAoCliente) return null;
  const agora = new Date();
  const c = p.consultorId ? await consultorDoLead(p.consultorId) : null;
  const quem = c ? c.nome.split(/\s+/)[0] : "o consultor";
  return agora >= p.prometidaPara
    ? `${quem} ficou de falar com ele e a hora já passou`
    : `${quem} fala com ele ${rotuloPromessa(p.prometidaPara, agora, p.horaPedida)}`;
}
