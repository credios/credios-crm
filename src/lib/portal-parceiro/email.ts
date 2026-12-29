import "server-only";

import { Resend } from "resend";

import { renderClientEmail } from "@/lib/notifications/client-email";

import { linkWhatsAppContato, primeiroNomeDe, type ContatoRelacionamento } from "./contato";
import { linkHeloisa, type FalaHeloisa } from "./heloisa";
import { listaDeProdutos } from "./produtos-texto";
import { metaDaEtapa, type Etapa } from "./status";

const apiKey = process.env.RESEND_API_KEY;
const replyTo = process.env.EMAIL_REPLY_TO;
const resend = apiKey ? new Resend(apiKey) : null;

const FROM = "Credios Parceiros <parceiros@credios.com.br>";
const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

/** Base pública do portal. Na virada de domínio basta setar PORTAL_PARCEIRO_URL. */
export function portalParceiroUrl(path = ""): string {
  const base =
    process.env.PORTAL_PARCEIRO_URL ??
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/portal-parceiro`;
  return `${base.replace(/\/$/, "")}${path}`;
}

function primeiroNome(nome: string): string {
  return esc(nome.trim().split(/\s+/)[0] || nome);
}

/** Todo valor digitado por alguém (nomes) passa por aqui antes de virar HTML. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function p(texto: string): string {
  return `<p style="margin:0 0 16px;color:#475467;font-size:16px;line-height:1.65;font-family:${FONT}">${texto}</p>`;
}

/** Convite para a conversa com a Heloísa, com a mensagem já escrita. */
function blocoHeloisa(texto: string, fala: FalaHeloisa): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 22px;background:#f5f7fb;border-radius:14px"><tr><td style="padding:18px">
    <p style="margin:0 0 10px;color:#475467;font-size:15px;line-height:1.6;font-family:${FONT}">${texto}</p>
    <p style="margin:0;font-size:15px;line-height:1.6;font-family:${FONT}"><a href="${linkHeloisa(fala)}" style="color:#2f55c7;text-decoration:none;font-weight:700">Chamar a Heloísa no WhatsApp</a></p>
  </td></tr></table>`;
}

async function enviar(input: {
  to: string | string[];
  subject: string;
  html: string;
  tag: string;
  attachments?: { filename: string; content: Buffer }[];
}): Promise<{ ok: boolean; reason?: string }> {
  if (!resend) return { ok: false, reason: "RESEND_API_KEY ausente" };
  try {
    const result = await resend.emails.send({
      from: FROM,
      to: input.to,
      replyTo,
      subject: input.subject,
      html: input.html,
      ...(input.attachments ? { attachments: input.attachments } : {}),
    });
    if (result.error) {
      console.error(`[portal-parceiro:${input.tag}] resend error:`, result.error);
      return { ok: false, reason: result.error.message };
    }
    return { ok: true };
  } catch (err) {
    console.error(`[portal-parceiro:${input.tag}] envio falhou:`, err);
    return { ok: false, reason: err instanceof Error ? err.message : "erro" };
  }
}

export async function sendConviteParceiroEmail(input: {
  nome: string;
  email: string;
  token: string;
  /** Contrato emitido junto com o convite: produtos que ele cobre. */
  contratoProdutos?: string[] | null;
  /** A Heloísa está atendendo parceiros: o e-mail convida a chamá-la. */
  comHeloisa?: boolean;
}) {
  const nome = primeiroNome(input.nome);
  const contrato = input.contratoProdutos?.length
    ? p(
        `Seu contrato de parceria (${listaDeProdutos(input.contratoProdutos)}) já está pronto: depois de criar a senha, você lê e assina pelo próprio portal, com um código enviado a este e-mail.`,
      )
    : "";
  const html = renderClientEmail({
    preheader: "Seu acesso ao portal de parceiros da Credios está pronto. Crie a sua senha.",
    title: `${nome}, seu acesso ao portal está pronto`,
    bodyHtml:
      p(
        "Este é o seu acesso ao <strong style=\"color:#0f1b3d\">portal de parceiros da Credios</strong>. Por lá você indica clientes, acompanha cada operação e vê as suas comissões.",
      ) +
      contrato +
      (input.comHeloisa
        ? blocoHeloisa(
            "<strong style=\"color:#0f1b3d\">Continue com a Heloísa pelo WhatsApp.</strong> Ela é a assistente virtual da Credios, tira as suas dúvidas sobre a parceria e ajuda até a assinatura do contrato.",
            "email",
          )
        : "") +
      p("O link abaixo vale por 7 dias e só pode ser usado uma vez."),
    cta: { href: portalParceiroUrl(`/convite/${input.token}`), label: "Criar minha senha" },
    footer: "Se você não esperava este e-mail, pode ignorá-lo.",
  });
  return enviar({
    to: input.email,
    subject: "Seu acesso ao portal de parceiros da Credios",
    html,
    tag: "convite",
  });
}

/** Foto, nome, cargo e os dois jeitos de falar com a pessoa. */
function blocoContato(c: ContatoRelacionamento): string {
  const wa = linkWhatsAppContato(c);
  // O Outlook não abre .webp: cada foto de public/equipe tem uma cópia .jpg.
  const foto = c.foto
    ? `${new URL(portalParceiroUrl()).origin}${c.foto.replace(/\.webp$/, ".jpg")}`
    : null;
  const link = "color:#2f55c7;text-decoration:none;font-weight:600";
  const linha = `font-size:15px;line-height:1.6;font-family:${FONT}`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:4px 0 22px;background:#f5f7fb;border-radius:14px"><tr>
    ${foto ? `<td width="72" valign="top" style="padding:18px 0 18px 18px"><img src="${foto}" alt="${esc(c.nome)}" width="72" height="72" style="display:block;width:72px;height:72px;border-radius:36px;border:0"></td>` : ""}
    <td valign="top" style="padding:18px">
      <p style="margin:0;color:#0f1b3d;font-weight:700;${linha}">${esc(c.nome)}</p>
      <p style="margin:0 0 8px;color:#475467;font-size:14px;line-height:1.5;font-family:${FONT}">${esc(c.cargo)}</p>
      ${wa ? `<p style="margin:0;${linha}"><a href="${esc(wa)}" style="${link}">Chamar no WhatsApp</a></p>` : ""}
      <p style="margin:0;${linha}"><a href="mailto:${esc(c.email)}" style="${link}">${esc(c.email)}</a></p>
    </td>
  </tr></table>`;
}

/**
 * Boas-vindas: uma vez, quando o parceiro cria a primeira senha. Sem percentual
 * de comissão (esse fica no contrato e no portal, com login).
 */
export async function sendBoasVindasParceiroEmail(input: {
  nome: string;
  email: string;
  produtos: string[];
  contato: ContatoRelacionamento | null;
  comHeloisa?: boolean;
}): Promise<{ ok: boolean; reason?: string }> {
  const { contato } = input;
  const produtos = listaDeProdutos(input.produtos);
  const passos = [
    "Ler o contrato de parceria e assinar, se ainda faltar a sua assinatura.",
    "Cadastrar a chave PIX em que você quer receber as comissões.",
    "Fazer uma simulação.",
    "Cadastrar o seu primeiro cliente.",
  ];
  const html = renderClientEmail({
    preheader: "Veja quem atende você e quais são os próximos passos.",
    title: `${primeiroNome(input.nome)}, que bom ter você com a gente`,
    bodyHtml:
      p(
        `A sua senha foi criada e o acesso ao portal de parceiros está pronto.${produtos ? ` Você vai trabalhar com ${produtos}.` : ""}`,
      ) +
      (contato
        ? p(`Quem cuida da parceria com você é ${esc(primeiroNomeDe(contato.nome))}. Pode chamar quando precisar.`) +
          blocoContato(contato)
        : p(
            `Ficou alguma dúvida? Escreva para <a href="mailto:parceiros@credios.com.br" style="color:#2f55c7">parceiros@credios.com.br</a>.`,
          )) +
      p('<strong style="color:#0f1b3d">Próximos passos</strong>') +
      `<ol style="margin:0 0 16px;padding-left:22px;color:#475467;font-size:16px;line-height:1.65;font-family:${FONT}">${passos
        .map((x) => `<li style="margin:0 0 6px">${x}</li>`)
        .join("")}</ol>` +
      (input.comHeloisa
        ? blocoHeloisa("Para dúvidas do dia a dia, a Heloísa, nossa assistente virtual, responde pelo WhatsApp.", "duvida")
        : "") +
      p("No portal você também encontra como funciona a sua remuneração e as dúvidas mais comuns."),
    cta: { href: portalParceiroUrl("/boas-vindas"), label: "Abrir o portal" },
  });
  return enviar({
    to: input.email,
    subject: "Boas-vindas à parceria com a Credios",
    html,
    tag: "boas-vindas",
  });
}

export async function sendResetSenhaParceiroEmail(input: {
  nome: string;
  email: string;
  token: string;
}) {
  const nome = primeiroNome(input.nome);
  const html = renderClientEmail({
    preheader: "Link para redefinir sua senha do portal de parceiros.",
    title: `${nome}, vamos redefinir sua senha`,
    bodyHtml:
      p("Recebemos uma solicitação para redefinir a senha do seu acesso ao portal de parceiros.") +
      p("O link vale por 1 hora. Se não foi você, ignore este e-mail: a sua senha continua a mesma."),
    cta: { href: portalParceiroUrl(`/redefinir-senha/${input.token}`), label: "Redefinir senha" },
  });
  return enviar({
    to: input.email,
    subject: "Redefinição de senha do portal de parceiros da Credios",
    html,
    tag: "reset",
  });
}

/** Aviso de segurança: a senha ou a chave PIX do parceiro mudou. */
export async function sendAvisoSegurancaParceiroEmail(input: {
  nome: string;
  email: string;
  oque: "senha" | "pix";
}) {
  const quando = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  const coisa = input.oque === "senha" ? "a senha do seu acesso" : "a chave PIX onde você recebe as comissões";
  const html = renderClientEmail({
    preheader: `Alteramos ${coisa}.`,
    title: `${primeiroNome(input.nome)}, ${input.oque === "senha" ? "sua senha foi alterada" : "sua chave PIX foi alterada"}`,
    bodyHtml:
      p(`Em ${quando}, ${coisa} no portal de parceiros da Credios foi alterada.`) +
      p(
        `Se foi você, não precisa fazer nada. <strong style="color:#0f1b3d">Se não foi</strong>, responda este e-mail ou escreva para parceiros@credios.com.br agora mesmo.${input.oque === "pix" ? " Seguramos o próximo pagamento até confirmar com você." : ""}`,
      ),
  });
  return enviar({
    to: input.email,
    subject:
      input.oque === "senha"
        ? "Sua senha do portal de parceiros foi alterada"
        : "Sua chave PIX no portal de parceiros foi alterada",
    html,
    tag: `aviso-${input.oque}`,
  });
}

export async function sendIndicacaoRecebidaEmail(input: {
  nome: string;
  email: string;
  clienteNome: string;
  leadId: string;
}) {
  const nome = primeiroNome(input.nome);
  const html = renderClientEmail({
    preheader: `Recebemos a indicação de ${esc(input.clienteNome)}.`,
    title: `${nome}, recebemos sua indicação`,
    bodyHtml:
      p(
        `A indicação de <strong style="color:#0f1b3d">${esc(input.clienteNome)}</strong> já está com a nossa equipe. Entramos em contato com o cliente em até 1 dia útil.`,
      ) + p("Você acompanha cada etapa pelo portal."),
    cta: { href: portalParceiroUrl(`/clientes/${input.leadId}`), label: "Acompanhar indicação" },
  });
  return enviar({
    to: input.email,
    subject: `Indicação recebida: ${input.clienteNome.replace(/[\r\n]/g, " ")}`,
    html,
    tag: "indicacao",
  });
}

export async function sendEtapaIndicacaoEmail(input: {
  nome: string;
  email: string;
  clienteNome: string;
  leadId: string;
  etapa: Etapa;
  produto?: string | null;
}) {
  const meta = metaDaEtapa(input.etapa, input.produto);
  // Uma frase por etapa: "avançou para Não aprovada" não faz sentido.
  const cliente = `<strong style="color:#0f1b3d">${esc(input.clienteNome)}</strong>`;
  const frase: Partial<Record<Etapa, string>> = {
    em_credito: `A indicação de ${cliente} entrou em análise de crédito.`,
    // Condomínio "fecha" na assinatura do contrato de crédito — a liberação
    // pode vir depois, em parcelas. Dizer "liberado" ali seria falso.
    liberada:
      input.produto === "CONDOMINIO"
        ? `Boa notícia: o contrato de crédito do condomínio ${cliente} foi assinado.`
        : `Boa notícia: o crédito de ${cliente} foi liberado.`,
    nao_aprovada: `A indicação de ${cliente} não foi aprovada.`,
  };
  const html = renderClientEmail({
    preheader: `${esc(input.clienteNome)}: ${meta.label}.`,
    title: `${primeiroNome(input.nome)}, novidade na sua indicação`,
    bodyHtml:
      p(
        frase[input.etapa] ??
          `A indicação de ${cliente} está em <strong style="color:#0f1b3d">${meta.label}</strong>.`,
      ) + p(meta.descricao),
    cta: { href: portalParceiroUrl(`/clientes/${input.leadId}`), label: "Ver no portal" },
  });
  return enviar({
    to: input.email,
    subject: `${meta.label}: ${input.clienteNome.replace(/[\r\n]/g, " ")}`,
    html,
    tag: "etapa",
  });
}

/** Parceiro que já tem login: há um contrato novo para assinar no portal. */
export async function sendNovoContratoParceiroEmail(input: {
  nome: string;
  email: string;
  produtos: string[];
  /** Já tem contrato assinado (nova versão) ou é o primeiro. */
  novaVersao: boolean;
}) {
  const html = renderClientEmail({
    preheader: "Seu contrato de parceria está pronto para assinar no portal.",
    title: `${primeiroNome(input.nome)}, ${input.novaVersao ? "há uma nova versão do seu contrato" : "seu contrato está pronto"}`,
    bodyHtml:
      p(
        `${input.novaVersao ? "A Credios emitiu uma nova versão do seu contrato de parceria" : "Seu contrato de parceria está pronto"}, cobrindo ${listaDeProdutos(input.produtos)}.`,
      ) +
      p(
        input.novaVersao
          ? "Leia e assine pelo portal, com um código enviado a este e-mail. Até lá, o contrato atual continua valendo."
          : "Leia e assine pelo portal, com um código enviado a este e-mail. Depois disso você já pode indicar clientes.",
      ),
    cta: { href: portalParceiroUrl("/contrato"), label: "Ler e assinar" },
  });
  return enviar({
    to: input.email,
    subject: input.novaVersao
      ? "Nova versão do seu contrato de parceria com a Credios"
      : "Seu contrato de parceria com a Credios está pronto",
    html,
    tag: "novo-contrato",
  });
}

/** Lembrete: contrato emitido e ainda não assinado (cron diário). */
export async function sendLembreteContratoEmail(input: {
  nome: string;
  email: string;
  produtos: string[];
  /** 1º ou 2º lembrete (o 2º é o último). */
  ordem: 1 | 2;
  comHeloisa?: boolean;
}) {
  const html = renderClientEmail({
    preheader: "Seu contrato de parceria está esperando a sua assinatura.",
    title: `${primeiroNome(input.nome)}, falta só assinar`,
    bodyHtml:
      p(
        `Seu contrato de parceria com a Credios (${listaDeProdutos(input.produtos)}) está pronto e esperando a sua assinatura. Você lê, recebe um código neste e-mail e assina pelo portal.`,
      ) +
      p(
        input.ordem === 2
          ? "Este é o último lembrete. Se ficou alguma dúvida sobre o contrato, é só responder este e-mail."
          : "Ficou alguma dúvida? É só responder este e-mail.",
      ) +
      (input.comHeloisa
        ? blocoHeloisa("Se preferir o WhatsApp, a Heloísa, nossa assistente virtual, ajuda você por lá.", "duvida")
        : ""),
    cta: { href: portalParceiroUrl("/contrato"), label: "Ler e assinar" },
  });
  return enviar({
    to: input.email,
    subject: "Seu contrato de parceria está esperando a sua assinatura",
    html,
    tag: "lembrete-contrato",
  });
}

/** Lembrete: comissão a pagar de parceiro PJ sem nota fiscal (cron diário). */
export async function sendLembreteNotaFiscalEmail(input: {
  nome: string;
  email: string;
  clientes: string[];
}) {
  const lista = input.clientes.slice(0, 10).map(esc).join(", ");
  const html = renderClientEmail({
    preheader: "Envie a nota fiscal para receber sua comissão.",
    title: `${primeiroNome(input.nome)}, falta a nota fiscal`,
    bodyHtml:
      p(
        `Sua comissão ${input.clientes.length > 1 ? "das indicações" : "da indicação"} de <strong style="color:#0f1b3d">${lista}</strong> está liberada para pagamento. Como seu cadastro é de pessoa jurídica, o pagamento sai depois que a nota fiscal chega.`,
      ) + p("Envie a nota pelo portal, na tela de comissões (PDF ou imagem, até 4 MB)."),
    cta: { href: portalParceiroUrl("/comissoes"), label: "Enviar nota fiscal" },
  });
  return enviar({
    to: input.email,
    subject: "Envie a nota fiscal para receber a sua comissão da Credios",
    html,
    tag: "lembrete-nf",
  });
}

export async function sendOtpContratoEmail(input: { nome: string; email: string; otp: string }) {
  const html = renderClientEmail({
    preheader: `Seu código de assinatura: ${input.otp}`,
    title: "Código para assinar o contrato",
    bodyHtml:
      p("Use o código abaixo para confirmar sua identidade e assinar o contrato de parceria:") +
      `<p style="margin:0 0 16px;text-align:center;font-family:'Courier New',monospace;font-size:32px;letter-spacing:8px;font-weight:700;color:#0f1b3d">${input.otp}</p>` +
      p("O código vale por 10 minutos. Se você não pediu este código, ignore este e-mail."),
  });
  return enviar({
    to: input.email,
    subject: `${input.otp} é o seu código de assinatura da Credios`,
    html,
    tag: "otp",
  });
}

export async function sendContratoAssinadoParceiroEmail(input: {
  nome: string;
  email: string;
  codigo: string;
}) {
  const html = renderClientEmail({
    preheader: "Recebemos sua assinatura. Seu acesso ao portal está liberado.",
    title: `${primeiroNome(input.nome)}, contrato assinado`,
    bodyHtml:
      p("Recebemos a sua assinatura no contrato de parceria e o seu acesso ao portal já está liberado.") +
      p(`A via final, com a assinatura da Credios, fica disponível no portal em seguida. Código de verificação: <strong style="color:#0f1b3d">${input.codigo}</strong>.`),
    cta: { href: portalParceiroUrl(""), label: "Abrir o portal" },
  });
  return enviar({ to: input.email, subject: "Contrato de parceria com a Credios assinado", html, tag: "assinado" });
}

export async function sendContratoConcluidoEmail(input: {
  nome: string;
  para: string[];
  codigo: string;
  hash: string;
  pdf: Buffer;
}) {
  const html = renderClientEmail({
    preheader: "A via final do contrato, assinada pelas duas partes, segue em anexo.",
    title: "Contrato de parceria concluído",
    bodyHtml:
      p(
        `O contrato de parceria entre <strong style="color:#0f1b3d">${esc(input.nome)}</strong> e a Credios foi assinado pelas duas partes. A via final, com as assinaturas e a trilha de auditoria, segue <strong style="color:#0f1b3d">em anexo</strong>. Guarde este e-mail.`,
      ) +
      p(`Código de verificação: <strong style="color:#0f1b3d">${input.codigo}</strong>`) +
      p(
        `Impressão digital (SHA-256) do arquivo anexo:<br><span style="font-family:'Courier New',monospace;font-size:12px;word-break:break-all">${input.hash}</span>`,
      ),
    cta: { href: portalParceiroUrl(`/verificar/${input.codigo}`), label: "Conferir autenticidade" },
  });
  return enviar({
    to: [...new Set(input.para.filter(Boolean))],
    subject: `Contrato de parceria concluído: ${input.codigo}`,
    html,
    tag: "concluido",
    attachments: [{ filename: `contrato-credios-${input.codigo}.pdf`, content: input.pdf }],
  });
}

/** Aviso interno: parceiro assinou, falta a contra-assinatura da Credios. */
export async function sendPedidoContraAssinaturaEmail(input: {
  para: string[];
  parceiroNome: string;
  parceiroId: string;
}) {
  if (input.para.length === 0) return { ok: true };
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/parceiros/${input.parceiroId}`;
  const html = renderClientEmail({
    preheader: `${esc(input.parceiroNome)} assinou o contrato de parceria.`,
    title: "Contrato aguardando a assinatura da Credios",
    bodyHtml: p(
      `<strong style="color:#0f1b3d">${esc(input.parceiroNome)}</strong> assinou o contrato de parceria. Falta a contra-assinatura da Credios para gerar a via final.`,
    ),
    cta: { href: url, label: "Abrir a ficha do parceiro" },
  });
  if (!resend) return { ok: false, reason: "RESEND_API_KEY ausente" };
  try {
    const r = await resend.emails.send({
      from: FROM,
      to: input.para,
      replyTo,
      subject: `Contrato para contra-assinar: ${input.parceiroNome.replace(/[\r\n]/g, " ")}`,
      html,
    });
    return r.error ? { ok: false, reason: r.error.message } : { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "erro" };
  }
}
