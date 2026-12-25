import "server-only";

import { and, asc, eq, gt } from "drizzle-orm";

import { mensagensTemplate, reunioes, users } from "../../../db/schema";
import { gerarAgendaToken } from "@/lib/agenda/token";
import type { PassoCadencia } from "@/lib/cadencia/tipos";
import { buscarCondominio } from "@/lib/condominio/persist";
import { db } from "@/lib/db";
import { conversasComHeloisa, type ConversaPronta } from "@/lib/leads/conversa-heloisa";
import { ehMensagemDeQuemConversou } from "@/lib/leads/conversou";
import { generatePortalToken, portalUrl } from "@/lib/portal/token";
import { ehCgi } from "@/lib/produtos";
import { LINKS_PREVIA, renderTemplate, reuniaoFalada } from "@/lib/templates";

// Prepara UMA mensagem pronta para UM lead: texto do banco + dados do lead +
// links dele ({{link_agenda}} → página pública de agendamento; {{link_docs}} →
// portal de documentos). Os links só são gerados quando o texto usa (o do portal
// cria linha no banco). Agenda e portal são do funil de CGI (CLAUDE.md §14): em
// outro produto a variável fica crua e a mensagem não sai (`motivoParaSegurar`).

export type LeadRender = {
  id: string;
  nome: string;
  cidade: string | null;
  estado: string | null;
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
  produto: string | null;
};

function baseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
}

/** Validade do link da agenda que o consultor manda: o cliente responde no tempo dele. */
const AGENDA_HORAS = 7 * 24;

/** O que o texto pode citar além do cadastro. Quem já tem o dado manda, para não buscar de novo. */
export type DadosDaMensagem = {
  sindico: string | null;
  reuniao: { inicio: Date; meetLink: string | null } | null;
  conversa: ConversaPronta | null;
};

export type OpcoesPreparoMensagem = {
  /** Só leitura: no lugar do link entra um aviso curto, sem criar nada. */
  previa?: boolean;
  /** Conteúdos já carregados (id do template → texto), para não buscar um a um. */
  conteudos?: Map<string, string>;
  dados?: Partial<DadosDaMensagem>;
};

/** Reunião marcada que ainda vai acontecer. */
async function proximaReuniao(leadId: string): Promise<DadosDaMensagem["reuniao"]> {
  const [r] = await db
    .select({ inicio: reunioes.inicio, meetLink: reunioes.meetLink })
    .from(reunioes)
    .where(
      and(eq(reunioes.leadId, leadId), eq(reunioes.status, "agendada"), gt(reunioes.inicio, new Date())),
    )
    .orderBy(asc(reunioes.inicio))
    .limit(1);
  return r ?? null;
}

/** Quem assina a mensagem: o dono do lead; sem dono, quem está mandando. */
export async function nomeDeQuemAssina(
  consultorId: string | null,
  usuario: { id: string; nome: string },
): Promise<string> {
  if (!consultorId || consultorId === usuario.id) return usuario.nome;
  const [dono] = await db
    .select({ nome: users.nome })
    .from(users)
    .where(eq(users.id, consultorId))
    .limit(1);
  return dono?.nome ?? usuario.nome;
}

export async function prepararMensagem(
  lead: LeadRender,
  templateId: string,
  consultorNome: string | null,
  opcoes?: OpcoesPreparoMensagem,
): Promise<string | null> {
  let conteudo = opcoes?.conteudos?.get(templateId) ?? null;
  if (conteudo == null) {
    const [tpl] = await db
      .select({ conteudo: mensagensTemplate.conteudo })
      .from(mensagensTemplate)
      .where(eq(mensagensTemplate.id, templateId))
      .limit(1);
    if (!tpl) return null;
    conteudo = tpl.conteudo;
  }

  const links: { agenda?: string; docs?: string } = {};
  if (ehCgi(lead)) {
    if (opcoes?.previa) {
      Object.assign(links, LINKS_PREVIA);
    } else {
      if (conteudo.includes("{{link_agenda}}")) {
        links.agenda = `${baseUrl()}/agendar/${gerarAgendaToken(lead.id, AGENDA_HORAS)}`;
      }
      if (conteudo.includes("{{link_docs}}")) {
        const { token } = await generatePortalToken(lead.id);
        const u = portalUrl(token);
        if (u.startsWith("http")) links.docs = u;
      }
    }
  }

  const d = opcoes?.dados;
  const [sindico, reuniao, conversa] = await Promise.all([
    d?.sindico !== undefined
      ? d.sindico
      : lead.produto === "CONDOMINIO" && conteudo.includes("{{sindico}}")
        ? buscarCondominio(lead.id).then((c) => c?.sindicoNome ?? null)
        : null,
    d?.reuniao !== undefined
      ? d.reuniao
      : conteudo.includes("{{reuniao_")
        ? proximaReuniao(lead.id)
        : null,
    d?.conversa !== undefined
      ? d.conversa
      : ehMensagemDeQuemConversou(conteudo)
        ? conversasComHeloisa([lead.id]).then((m) => m.get(lead.id) ?? null)
        : null,
  ]);

  return renderTemplate(
    conteudo,
    {
      nome: lead.nome,
      sindico,
      cidade: lead.cidade,
      estado: lead.estado,
      valorCreditoCentavos: lead.valorCreditoCentavos,
      valorImovelCentavos: lead.valorImovelCentavos,
      consultor: consultorNome,
      ...(reuniao
        ? { reuniaoQuando: reuniaoFalada(reuniao.inicio), reuniaoLink: reuniao.meetLink }
        : {}),
      ...conversa,
    },
    links,
  );
}

/** A mensagem do passo: a da tarefa, a de apoio da ligação ou a despedida opcional. */
export async function prepararMensagemPasso(
  lead: LeadRender,
  passo: PassoCadencia,
  consultorNome: string | null,
  opcoes?: OpcoesPreparoMensagem,
): Promise<string | null> {
  return passo.templateId ? prepararMensagem(lead, passo.templateId, consultorNome, opcoes) : null;
}
