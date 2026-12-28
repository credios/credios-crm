import "server-only";

import { Resend } from "resend";

import { formatPhoneNacional } from "@/lib/formatters/phone";
import { renderClientEmail } from "@/lib/notifications/client-email";
import { appUrl, detailsSection, renderEmailLayout } from "@/lib/notifications/email-layout";
import { emailsDosAdmins, erroSemDados } from "@/lib/parceiros/cadastro";

import { eventoDoParceiro } from "./banco";
import type { AvisoEquipe, EstadoConversa } from "./tipos";

// E-mails desta conversa. Sem RESEND_API_KEY nada sai (teste e desenvolvimento).
// Erro de envio só vai para o log: a conversa não para por isso.

const NUMERO_HELOISA = "554720171026";

async function enviar(p: { from: string; to: string[]; subject: string; html: string }): Promise<boolean> {
  const chave = process.env.RESEND_API_KEY;
  if (!chave || p.to.length === 0) return false;
  try {
    const r = await new Resend(chave).emails.send({
      ...p,
      replyTo: process.env.EMAIL_REPLY_TO ?? undefined,
    });
    if (r.error) console.error("[heloisa/parceiros] e-mail:", erroSemDados(r.error));
    return !r.error;
  } catch (e) {
    console.error("[heloisa/parceiros] e-mail falhou:", erroSemDados(e));
    return false;
  }
}

const TEXTO: Record<AvisoEquipe["tipo"], { titulo: string; intro: string }> = {
  passou: {
    titulo: "Parceiro esperando a equipe",
    intro:
      "A Heloísa passou esta conversa para uma pessoa e disse que o retorno é em até 1 dia útil. Ela não responde mais até alguém falar com o parceiro.",
  },
  pergunta: {
    titulo: "Pergunta de parceiro sem resposta",
    intro:
      "A Heloísa não soube responder e disse que a equipe responde em até 1 dia útil. O atendimento automático continua no resto.",
  },
  voltou: {
    titulo: "Parceiro voltou a escrever",
    intro:
      "Esta pessoa tinha pedido para não receber mensagens e escreveu de novo. A Heloísa não respondeu. Fale com ela pelo WhatsApp.",
  },
  cliente: {
    titulo: "Cliente também quer ser parceiro",
    intro:
      "A Heloísa seguiu com o crédito, que é o primeiro assunto desta pessoa. Quando for a hora, fale com ela sobre a parceria.",
  },
  nao_saiu: {
    titulo: "Resposta ao parceiro não saiu",
    intro:
      "O WhatsApp recusou a resposta da Heloísa duas vezes, ou o prazo de 24 horas para responder passou. A pessoa está sem resposta. Fale com ela por telefone ou por e-mail.",
  },
  parada: {
    titulo: "Pedido de parada não gravado",
    intro:
      "Esta pessoa pediu para não receber mais mensagens. A Heloísa parou nesta conversa, mas o número não entrou na lista de bloqueio. Confira antes de qualquer outro envio automático para ele.",
  },
};

/** Histórico do parceiro (se houver cadastro) e e-mail aos admins. */
export async function avisarEquipe(e: EstadoConversa, a: AvisoEquipe): Promise<void> {
  const t = TEXTO[a.tipo];
  if (e.parceiroId) {
    await eventoDoParceiro(e.parceiroId, `heloisa_parceiro_${a.tipo}`, `${t.titulo}: ${a.motivo}.`).catch((err) =>
      console.error("[heloisa/parceiros] histórico falhou:", erroSemDados(err)),
    );
  }
  if (a.semEmail) return;
  const nome = e.dados.empresa ?? e.dados.nome ?? e.dados.representanteNome ?? null;
  await enviar({
    from: process.env.EMAIL_FROM ?? "crm@credios.com.br",
    to: await emailsDosAdmins().catch(() => []),
    subject: `${t.titulo}: ${(nome ?? formatPhoneNacional(e.telefone)).replace(/[\r\n]/g, " ")}`,
    html: renderEmailLayout({
      preheader: a.motivo,
      eyebrow: "Parceiros",
      eyebrowTone: "warning",
      title: t.titulo,
      intro: t.intro,
      contentHtml: detailsSection("Conversa", [
        ["Motivo", a.motivo],
        ["Nome", nome],
        ["WhatsApp", formatPhoneNacional(e.telefone)],
        ["Última mensagem", a.trecho || null],
      ]),
      ctas: [
        { href: appUrl(`/admin/whatsapp?c=${e.fone.slice(-8)}`), label: "Abrir a conversa" },
        ...(e.parceiroId ? [{ href: appUrl(`/parceiros/${e.parceiroId}`), label: "Abrir a ficha" }] : []),
      ],
    }),
  });
}

const LEMBRETE = {
  cadastro: {
    titulo: "Seu cadastro de parceiro ficou pela metade",
    resumo: "O que você já informou está guardado.",
    corpo:
      "O que você já informou está guardado. Para terminar, é só continuar a conversa com a Heloísa no WhatsApp. Leva poucos minutos.",
    fala: "Oi! Quero continuar o meu cadastro de parceiro.",
    botao: "Continuar no WhatsApp",
  },
  senha: {
    titulo: "Falta criar a sua senha do portal de parceiros",
    resumo: "O seu cadastro está feito.",
    corpo:
      "O seu cadastro está feito, e o contrato já está pronto para você ler e assinar. Falta criar a senha, pelo link que enviamos para este e-mail. Se não encontrar, chame a Heloísa no WhatsApp que ela envia de novo.",
    fala: "Oi! Preciso de um novo link para criar a minha senha do portal de parceiros.",
    botao: "Pedir um novo link",
  },
} as const;

/**
 * Lembrete fora da janela do WhatsApp. O endereço ainda não foi confirmado: por
 * isso o e-mail não leva dado nenhum nem o link do cadastro (que abre
 * preenchido), só o caminho de volta à conversa.
 */
export function enviarLembretePorEmail(para: string, falta: keyof typeof LEMBRETE): Promise<boolean> {
  const l = LEMBRETE[falta];
  return enviar({
    from: "Credios Parceiros <parceiros@credios.com.br>",
    to: [para],
    subject: l.titulo,
    html: renderClientEmail({
      preheader: l.resumo,
      title: l.titulo,
      bodyHtml: `<p style="margin:0 0 16px;color:#475467;font-size:15px;line-height:1.65">${l.corpo}</p>`,
      cta: { href: `https://wa.me/${NUMERO_HELOISA}?text=${encodeURIComponent(l.fala)}`, label: l.botao },
      footer: "Se você não começou este cadastro, pode ignorar este e-mail.",
    }),
  });
}
