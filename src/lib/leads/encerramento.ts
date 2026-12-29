import "server-only";

import { and, eq, gt } from "drizzle-orm";

import { interacoes, leads as leadsTable, reunioes } from "../../../db/schema";
import { db } from "@/lib/db";
import { sendNaoSeguiremosEmail } from "@/lib/notifications/email";
import { ehMotivoAdministrativo } from "@/lib/portal-parceiro/status";
import { clienteEsperaResposta } from "@/lib/leads/espera-resposta";
import { fraseRecusa, msgRecusa } from "@/lib/leads/recusa";
import { aceitaContatoAutomatizado } from "@/lib/produtos";
import { condicaoCumpre } from "@/lib/promessas/registrar";
import { cancelarReuniao } from "@/lib/sdr/agendar";
import { alertarEquipe } from "@/lib/whatsapp/alertas";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { prometerContato } from "@/lib/whatsapp/contato-prometido";
import { janela24hAberta } from "@/lib/whatsapp/janela";
import { enviarTextoWhatsApp } from "@/lib/whatsapp/meta";

// Efeitos de ENCERRAMENTO de lead (desqualificado/perdido) sobre reuniões e
// comunicação com o cliente:
//   - perdido E desqualificado: reuniões FUTURAS são canceladas (Google +
//     CRM) — sem isso o evento ficava vivo na agenda e os lembretes de
//     30/15 min disparavam pra um lead já encerrado.
//   - só desqualificado: o cliente é avisado com educação — WhatsApp pela
//     Heloísa (se a janela de 24h estiver aberta) E e-mail (backup, layout
//     de cliente). A mensagem é marcada como aviso de desqualificação, o que
//     SILENCIA o bot dali em diante (padrão jaAvisouDesqualificado).
//     O texto fala de garantia de imóvel e vem da Heloísa: vale só pra lead
//     que aceita contato automatizado (CGI sem parceiro). Condomínio e
//     cliente de parceiro são avisados pelo consultor.
//   - motivo ADMINISTRATIVO (lead duplicado, teste): nenhum aviso. O crédito
//     não foi recusado — no duplicado, o lead original segue em atendimento e
//     o "não seguiremos" chegava a quem estava negociando (caso de 16/12/2026).
//   - quem FEZ REUNIÃO ou MANDOU DOCUMENTOS não recebe recusa automática
//     (owner, 24/12/2026): a resposta é de uma pessoa. O consultor recebe um
//     lembrete com hora — a não ser que já tenha falado com o cliente agora.
//   - quem escreveu "pare" não recebe nada.

function primeiroNome(nome: string | null): string {
  return (nome ?? "").trim().split(/\s+/)[0] ?? "";
}

/** Contato do consultor nesse intervalo antes de encerrar: ele já deu a resposta. */
const CONTATO_RECENTE_MS = 48 * 60 * 60 * 1000;

async function semAviso(leadId: string, conteudo: string): Promise<void> {
  await db
    .insert(interacoes)
    .values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo,
      metadata: { encerramento: "desqualificado", aviso_suprimido: true } as never,
    })
    .catch((e) => console.error("[encerramento] registro do aviso suprimido falhou:", e));
}

type LeadRow = typeof leadsTable.$inferSelect;

/**
 * Chamar DEPOIS do update de status. Best-effort de ponta a ponta: nenhuma
 * falha aqui pode desfazer o encerramento do lead.
 */
export async function aoEncerrarLead(
  lead: LeadRow,
  novoStatus: "perdido" | "desqualificado",
): Promise<void> {
  // 1) Cancela reuniões FUTURAS abertas (Google + CRM + timeline).
  let tinhaReuniao = false;
  try {
    const futuras = await db
      .select({ id: reunioes.id, inicio: reunioes.inicio })
      .from(reunioes)
      .where(
        and(
          eq(reunioes.leadId, lead.id),
          eq(reunioes.status, "agendada"),
          gt(reunioes.inicio, new Date()),
        ),
      );
    for (const r of futuras) {
      await cancelarReuniao(r.id);
      tinhaReuniao = true;
      await db.insert(interacoes).values({
        leadId: lead.id,
        autorId: null,
        tipo: "evento_sistema",
        conteudo: `Reunião cancelada automaticamente — lead ${novoStatus}.`,
        metadata: { reuniaoId: r.id, encerramento: novoStatus } as never,
      });
    }
  } catch (e) {
    console.error("[encerramento] cancelar reuniões falhou:", e);
  }

  if (novoStatus !== "desqualificado") return;
  if (!aceitaContatoAutomatizado(lead)) return;
  if (ehMotivoAdministrativo(lead.motivoDesqualificacao)) {
    await semAviso(
      lead.id,
      `Aviso de recusa não enviado ao cliente: encerramento administrativo (${lead.motivoDesqualificacao}).`,
    );
    return;
  }

  if (await contatoBloqueado(lead.whatsapp)) {
    await semAviso(lead.id, "Aviso de recusa não enviado: o cliente pediu para não receber mensagens automáticas.");
    return;
  }

  // Fez reunião ou mandou documentos: a resposta é de uma pessoa.
  try {
    if (await clienteEsperaResposta(lead.id)) {
      const [falou] = await db
        .select({ id: interacoes.id })
        .from(interacoes)
        .where(and(condicaoCumpre(lead.id), gt(interacoes.criadoEm, new Date(Date.now() - CONTATO_RECENTE_MS))))
        .limit(1);
      if (falou) {
        await semAviso(lead.id, "Aviso automático de recusa não enviado: o consultor falou com o cliente há pouco.");
        return;
      }
      const c = await prometerContato(lead, {
        motivo: "resposta_pendente",
        assunto: "Fez reunião ou mandou documentos e a solicitação foi encerrada. Falta dar a resposta a ele",
        silenciosa: true,
      });
      await alertarEquipe(
        c.lead,
        "resposta_pendente",
        "",
        "",
        {
          ouviu:
            "O cliente fez reunião ou mandou documentos, então a recusa não saiu no automático. Fale com ele pessoalmente.",
          consultor: c.consultor,
        },
      );
      return;
    }
  } catch (e) {
    // Na dúvida, não mandar uma recusa automática a quem pode ter feito reunião.
    console.error("[encerramento] checagem de resposta pessoal falhou — aviso não enviado:", e);
    return;
  }

  // 2) WhatsApp educado pela Heloísa — só com a janela de 24h aberta (texto
  //    livre fora da janela é rejeitado pela Meta). Marcado como aviso de
  //    desqualificação → o bot silencia depois disso.
  try {
    if (lead.whatsapp && (await janela24hAberta(lead.id))) {
      const texto = msgRecusa(primeiroNome(lead.nome), lead, { tinhaReuniao });
      const envio = await enviarTextoWhatsApp(lead.whatsapp.replace(/\D/g, ""), texto);
      if (envio.ok) {
        await db.insert(interacoes).values({
          leadId: lead.id,
          autorId: null,
          tipo: "whatsapp_enviado",
          conteudo: texto,
          metadata: {
            canal: "whatsapp_ia",
            automatico: true,
            desqualificado_aviso: true,
            wamid: envio.id ?? null,
          } as never,
        });
      }
    }
  } catch (e) {
    console.error("[encerramento] whatsapp falhou:", e);
  }

  // 3) E-mail educado (layout de cliente) — sempre que houver e-mail, como
  //    garantia de entrega mesmo sem janela de WhatsApp.
  try {
    if (lead.email) {
      await sendNaoSeguiremosEmail({
        to: lead.email,
        primeiroNome: primeiroNome(lead.nome),
        tinhaReuniao,
        recusa: fraseRecusa(lead),
      });
      await db.insert(interacoes).values({
        leadId: lead.id,
        autorId: null,
        tipo: "evento_sistema",
        conteudo: "E-mail enviado ao cliente: não seguiremos com a operação no momento.",
        metadata: { encerramento: "desqualificado", email: true } as never,
      });
    }
  } catch (e) {
    console.error("[encerramento] email falhou:", e);
  }
}
