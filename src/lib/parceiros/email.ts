import "server-only";

import { Resend } from "resend";

import { linkHeloisa } from "@/lib/portal-parceiro/heloisa";
import {
  CLIENT_EMAIL_FROM,
  renderClientEmail,
} from "@/lib/notifications/client-email";
import {
  appUrl,
  detailsSection,
  escape,
  renderEmailLayout,
} from "@/lib/notifications/email-layout";
import {
  PARCEIRO_SEGMENTO_LABEL,
  type ParceiroSegmento,
} from "@/lib/parceiros/constants";

// E-mails do módulo de Parceiros. Duas pontas:
//   - admin: candidato novo chegou (triagem é do admin, não roteia); cadastro
//     feito pelo próprio parceiro, e o que nele precisa de gente
//   - candidato: auto-reply "recebemos, retornamos em 1 dia útil"
// Falha silenciosa (loga e segue) — webhook nunca quebra por e-mail.

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM ?? "crm@credios.com.br";
const replyTo = process.env.EMAIL_REPLY_TO;
const resend = apiKey ? new Resend(apiKey) : null;

type Candidato = {
  id: string;
  nome: string;
  email: string | null;
  whatsapp: string | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
  mensagem: string | null;
};

function segmentoLabel(s: string | null): string {
  if (!s) return "—";
  return PARCEIRO_SEGMENTO_LABEL[s as ParceiroSegmento] ?? s;
}

/** Notifica admins: candidato a parceiro chegou (fila de triagem). */
export async function sendParceiroCandidatoEmail(
  candidato: Candidato,
  recipients: string[],
): Promise<void> {
  if (!resend || recipients.length === 0) return;
  try {
    const html = renderEmailLayout({
      preheader: `Candidato a parceiro: ${candidato.nome}`,
      eyebrow: "Parceiros",
      title: "Novo candidato a parceiro",
      intro:
        "Chegou pela página de parceiros e está aguardando a sua triagem no CRM.",
      contentHtml: detailsSection("Dados do candidato", [
        ["Nome", escape(candidato.nome)],
        ["Segmento", escape(segmentoLabel(candidato.segmento))],
        ["WhatsApp", candidato.whatsapp ? escape(candidato.whatsapp) : null],
        ["E-mail", candidato.email ? escape(candidato.email) : null],
        [
          "Cidade/UF",
          [candidato.cidade, candidato.estado].filter(Boolean).join("/") || null,
        ],
        ["Mensagem", candidato.mensagem ? escape(candidato.mensagem) : null],
      ]),
      ctas: [
        {
          href: appUrl(`/parceiros/${candidato.id}`),
          label: "Fazer triagem no CRM",
        },
      ],
    });
    const r = await resend.emails.send({
      from,
      to: recipients,
      replyTo,
      subject: `Candidato a parceiro: ${candidato.nome}`,
      html,
    });
    if (r.error) console.error("[parceiros/email] admin:", r.error);
  } catch (err) {
    console.error("[parceiros/email] admin falhou:", err);
  }
}

type AvisoCadastro = {
  tipo: "criado" | "completado" | "conflito" | "sem_contrato" | "sem_acesso";
  id: string;
  nome: string;
  /** Produtos escolhidos, o que é diferente ou o que impediu. */
  detalhe: string;
  /** "pela página de cadastro do portal" */
  deOnde?: string;
};

const TEXTO_CADASTRO: Record<
  AvisoCadastro["tipo"],
  { assunto: string; titulo: string; intro: (deOnde: string) => string; rotulo: string; precisaDeGente: boolean }
> = {
  criado: {
    assunto: "Novo cadastro de parceiro",
    titulo: "Novo cadastro de parceiro",
    intro: (d) => `O cadastro foi feito ${d}. O contrato e o convite saem sozinhos. Não precisa fazer nada agora.`,
    rotulo: "Produtos",
    precisaDeGente: false,
  },
  completado: {
    assunto: "Candidato completou o cadastro",
    titulo: "Candidato completou o cadastro",
    intro: (d) => `Os dados que faltavam chegaram ${d}. O contrato e o convite saem sozinhos. Não precisa fazer nada agora.`,
    rotulo: "Produtos",
    precisaDeGente: false,
  },
  conflito: {
    assunto: "Cadastro de parceiro para conferir",
    titulo: "Cadastro de parceiro para conferir",
    intro: (d) =>
      `Alguém tentou se cadastrar ${d} com dados diferentes dos que já temos. Nada foi mudado. O que foi informado está no histórico da ficha. A pessoa espera um retorno em até 1 dia útil.`,
    rotulo: "O que não bate",
    precisaDeGente: true,
  },
  sem_contrato: {
    assunto: "Cadastro de parceiro parado",
    titulo: "Cadastro de parceiro parado",
    intro: () =>
      "O cadastro está salvo, mas o contrato ou o convite não foi enviado. Confira e envie pela ficha do parceiro. A pessoa está esperando.",
    rotulo: "O que impediu",
    precisaDeGente: true,
  },
  sem_acesso: {
    assunto: "Parceiro sem acesso tentou se cadastrar de novo",
    titulo: "Parceiro sem acesso tentou se cadastrar de novo",
    intro: () => "O cadastro já existe e não foi mudado. O e-mail de acesso não pôde ser enviado.",
    rotulo: "Motivo",
    precisaDeGente: true,
  },
};

/** Avisa os admins sobre um cadastro feito pelo próprio parceiro. */
export async function sendCadastroParceiroEquipeEmail(
  a: AvisoCadastro,
  recipients: string[],
): Promise<void> {
  if (!resend || recipients.length === 0) return;
  const t = TEXTO_CADASTRO[a.tipo];
  try {
    const r = await resend.emails.send({
      from,
      to: recipients,
      replyTo,
      subject: `${t.assunto}: ${a.nome.replace(/[\r\n]/g, " ")}`,
      html: renderEmailLayout({
        preheader: `${t.titulo}: ${a.nome}`,
        eyebrow: "Parceiros",
        eyebrowTone: t.precisaDeGente ? "warning" : undefined,
        title: t.titulo,
        intro: t.intro(a.deOnde ?? ""),
        contentHtml: detailsSection("Cadastro", [
          ["Parceiro", a.nome],
          [t.rotulo, a.detalhe],
        ]),
        ctas: [{ href: appUrl(`/parceiros/${a.id}`), label: "Abrir a ficha do parceiro" }],
      }),
    });
    if (r.error) console.error("[parceiros/email] cadastro:", r.error);
  } catch (err) {
    console.error("[parceiros/email] cadastro falhou:", err);
  }
}

const PARAGRAFO = 'style="margin:0 0 16px;color:#475467;font-size:15px;line-height:1.65"';

function primeiroNomeSeguro(nome: string): string {
  return escape(nome.trim().split(/\s+/)[0] || nome);
}

/**
 * Auto-reply ao candidato do site: recebemos, retornamos em 1 dia útil. Com o
 * cadastro público aberto, leva também o convite para adiantar o cadastro.
 */
export async function sendParceiroAutoReplyEmail(candidato: {
  nome: string;
  email: string;
  /** Endereço da página de cadastro. Null = página fechada. */
  cadastroUrl?: string | null;
  /** A Heloísa está atendendo parceiros: o cadastro também pode ser feito com ela. */
  comHeloisa?: boolean;
}): Promise<void> {
  if (!resend) return;
  const { cadastroUrl } = candidato;
  try {
    const html = renderClientEmail({
      preheader: cadastroUrl
        ? "Você já pode completar o seu cadastro. Nosso time retorna em até 1 dia útil."
        : "Nosso time comercial retorna em até 1 dia útil.",
      title: `${primeiroNomeSeguro(candidato.nome)}, recebemos o seu interesse!`,
      bodyHtml:
        `<p ${PARAGRAFO}>Obrigado por querer fazer parte do programa de parceiros da Credios. ` +
        `Nosso time comercial entra em contato em até <strong>1 dia útil</strong> para conversar sobre a parceria.</p>` +
        (cadastroUrl
          ? `<p ${PARAGRAFO}>Se quiser adiantar, complete o seu cadastro agora. Leva poucos minutos. ` +
            `Depois você recebe por e-mail o acesso ao portal e o contrato para ler e assinar.</p>`
          : `<p ${PARAGRAFO}>Você indica o cliente e nós cuidamos de todo o processo de crédito.</p>`) +
        (candidato.comHeloisa
          ? `<p ${PARAGRAFO}>Prefere o WhatsApp? <a href="${linkHeloisa("interesse")}" style="color:#2f55c7;font-weight:700;text-decoration:none">Chame a Heloísa</a>, ` +
            `nossa assistente virtual. Ela tira as suas dúvidas e faz o cadastro com você.</p>`
          : ""),
      ...(cadastroUrl ? { cta: { href: cadastroUrl, label: "Completar o meu cadastro" } } : {}),
      footer:
        "Credios · Blumenau/SC. Você recebeu este e-mail porque preencheu o " +
        "formulário de parceiros em credios.com.br",
    });
    const r = await resend.emails.send({
      from: CLIENT_EMAIL_FROM,
      to: [candidato.email],
      replyTo,
      subject: "Recebemos o seu interesse no Programa de Parceiros da Credios",
      html,
    });
    if (r.error) console.error("[parceiros/email] auto-reply:", r.error);
  } catch (err) {
    console.error("[parceiros/email] auto-reply falhou:", err);
  }
}

/**
 * Cadastro que a equipe vai conferir. Não diz o motivo: contar que o documento
 * ou o telefone já existe revelaria o cadastro de outra pessoa.
 */
export async function sendCadastroEmConferenciaEmail(pessoa: { nome: string; email: string }): Promise<void> {
  if (!resend) return;
  try {
    const r = await resend.emails.send({
      from: CLIENT_EMAIL_FROM,
      to: [pessoa.email],
      replyTo,
      subject: "Recebemos o seu cadastro de parceiro na Credios",
      html: renderClientEmail({
        preheader: "Vamos conferir os dados e falar com você em até 1 dia útil.",
        title: `${primeiroNomeSeguro(pessoa.nome)}, recebemos o seu cadastro`,
        bodyHtml:
          `<p ${PARAGRAFO}>Nosso time vai conferir os dados e falar com você em até <strong>1 dia útil</strong>, ` +
          `pelo WhatsApp ou por este e-mail.</p>` +
          `<p ${PARAGRAFO}>Se quiser adiantar algo, é só responder esta mensagem.</p>`,
        footer: "Se você não fez este cadastro, pode ignorar este e-mail.",
      }),
    });
    if (r.error) console.error("[parceiros/email] conferência:", r.error);
  } catch (err) {
    console.error("[parceiros/email] conferência falhou:", err);
  }
}

/**
 * Avisa quem recebeu parceiro(s) na carteira — transferência, distribuição
 * automática da triagem ou atribuição pelo admin. Um e-mail por lote.
 */
export async function sendParceirosNaCarteiraEmail(input: {
  para: { email: string; nome: string };
  parceiros: { id: string; nome: string }[];
  motivo?: string | null;
  leadsMovidos?: number;
}): Promise<void> {
  if (!resend || input.parceiros.length === 0) return;
  const um = input.parceiros.length === 1;
  try {
    const lista = input.parceiros
      .slice(0, 15)
      .map((p) => `<li><a href="${appUrl(`/parceiros/${p.id}`)}">${escape(p.nome)}</a></li>`)
      .join("");
    const html = renderEmailLayout({
      preheader: um
        ? `${input.parceiros[0]!.nome} agora está na sua carteira.`
        : `${input.parceiros.length} parceiros agora estão na sua carteira.`,
      eyebrow: "Parceiros",
      title: um ? "Parceiro novo na sua carteira" : "Parceiros novos na sua carteira",
      intro:
        `Os clientes que ${um ? "ele indicar" : "eles indicarem"} passam a vir para você.` +
        (input.leadsMovidos ? ` ${input.leadsMovidos} lead(s) em andamento vieram junto.` : "") +
        (input.motivo ? ` Motivo: ${escape(input.motivo)}.` : ""),
      contentHtml: `<ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.7">${lista}</ul>` +
        (input.parceiros.length > 15 ? `<p>E mais ${input.parceiros.length - 15}.</p>` : ""),
      ctas: [{ href: appUrl("/parceiros?responsavel=eu"), label: "Abrir minha carteira" }],
    });
    const r = await resend.emails.send({
      from,
      to: [input.para.email],
      replyTo,
      subject: um
        ? `Parceiro na sua carteira: ${input.parceiros[0]!.nome.replace(/[\r\n]/g, " ")}`
        : `${input.parceiros.length} parceiros na sua carteira`,
      html,
    });
    if (r.error) console.error("[parceiros/email] carteira:", r.error);
  } catch (err) {
    console.error("[parceiros/email] carteira falhou:", err);
  }
}

/** Resumo semanal da carteira para o responsável (cron, às segundas). */
export async function sendResumoSemanalCarteiraEmail(input: {
  para: { email: string; nome: string };
  carteira: number;
  ativos: number;
  leadsSemana: number;
  alertas: { parceiroId: string; nome: string; rotulo: string }[];
}): Promise<void> {
  if (!resend) return;
  const primeiro = input.para.nome.trim().split(/\s+/)[0] || input.para.nome;
  const itens = input.alertas
    .slice(0, 20)
    .map(
      (a) =>
        `<li><a href="${appUrl(`/parceiros/${a.parceiroId}`)}">${escape(a.nome)}</a>: ${escape(a.rotulo)}</li>`,
    )
    .join("");
  try {
    const html = renderEmailLayout({
      preheader: `${input.leadsSemana} indicação(ões) na semana · ${input.alertas.length} ponto(s) de atenção`,
      eyebrow: "Parceiros",
      title: `${primeiro}, sua carteira na semana`,
      intro: `Você cuida de ${input.carteira} parceiro(s), ${input.ativos} ativo(s). Eles indicaram ${input.leadsSemana} cliente(s) nos últimos 7 dias.`,
      contentHtml: input.alertas.length
        ? `<p style="margin:0 0 8px;font-weight:600">Precisa de você</p><ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.7">${itens}</ul>` +
          (input.alertas.length > 20 ? `<p>E mais ${input.alertas.length - 20} no CRM.</p>` : "")
        : `<p style="margin:0 0 16px">Nada pendente. Bom momento para chamar quem anda quieto.</p>`,
      ctas: [{ href: appUrl("/parceiros?responsavel=eu"), label: "Abrir minha carteira" }],
    });
    const r = await resend.emails.send({
      from,
      to: [input.para.email],
      replyTo,
      subject: `Sua carteira de parceiros na semana (${input.alertas.length} ponto(s) de atenção)`,
      html,
    });
    if (r.error) console.error("[parceiros/email] resumo semanal:", r.error);
  } catch (err) {
    console.error("[parceiros/email] resumo semanal falhou:", err);
  }
}
