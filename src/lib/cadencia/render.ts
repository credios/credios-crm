import "server-only";

import { eq } from "drizzle-orm";

import { mensagensTemplate } from "../../../db/schema";
import { gerarAgendaToken } from "@/lib/agenda/token";
import { db } from "@/lib/db";
import { buscarCondominio } from "@/lib/condominio/persist";
import { generatePortalToken, portalUrl } from "@/lib/portal/token";
import { ehCgi } from "@/lib/produtos";
import { renderTemplate } from "@/lib/templates";
import type { PassoCadencia } from "@/lib/cadencia/config";

// Prepara a mensagem PRONTA de um passo da cadência: template do playbook +
// variáveis do lead + links por lead ({{link_agenda}} → página pública de
// agendamento do CRM; {{link_docs}} → portal de documentos). Tokens só são
// gerados quando o template realmente usa o placeholder (o de docs cria linha
// no banco — não gerar à toa). Agenda pública e portal de documentos são do
// funil de CGI (CLAUDE.md §14): em outro produto o placeholder fica visível
// pro consultor tirar. Condomínio resolve {{sindico}} pela tabela-irmã.

type LeadRender = {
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

/** Opções só de leitura (prévia na Minha mesa). */
export type OpcoesPreparoMensagem = {
  /**
   * Prévia: nenhum link de verdade é gerado (o do portal criaria uma linha no
   * banco a cada vez que a página abre). No lugar entra um aviso curto.
   */
  previa?: boolean;
  /** Conteúdos já carregados (id do template → texto), para não buscar um a um. */
  conteudos?: Map<string, string>;
};

export async function prepararMensagemPasso(
  lead: LeadRender,
  passo: PassoCadencia,
  consultorNome: string | null,
  opcoes?: OpcoesPreparoMensagem,
): Promise<string | null> {
  if (passo.tipo !== "mensagem" || !passo.templateId) return null;
  let conteudo = opcoes?.conteudos?.get(passo.templateId) ?? null;
  if (conteudo == null) {
    const [tpl] = await db
      .select({ conteudo: mensagensTemplate.conteudo })
      .from(mensagensTemplate)
      .where(eq(mensagensTemplate.id, passo.templateId))
      .limit(1);
    if (!tpl) return null;
    conteudo = tpl.conteudo;
  }
  const tpl = { conteudo };

  const cgi = ehCgi(lead);
  const links: { agenda?: string; docs?: string } = {};
  if (cgi && tpl.conteudo.includes("{{link_agenda}}")) {
    links.agenda = opcoes?.previa
      ? "[link para o cliente agendar]"
      : `${baseUrl()}/agendar/${gerarAgendaToken(lead.id)}`;
  }
  if (cgi && tpl.conteudo.includes("{{link_docs}}")) {
    if (opcoes?.previa) {
      links.docs = "[link do portal de documentos]";
    } else {
      const { token } = await generatePortalToken(lead.id);
      const u = portalUrl(token);
      if (u.startsWith("http")) links.docs = u;
    }
  }

  const sindico =
    lead.produto === "CONDOMINIO" && tpl.conteudo.includes("{{sindico}}")
      ? ((await buscarCondominio(lead.id))?.sindicoNome ?? null)
      : null;

  return renderTemplate(
    tpl.conteudo,
    {
      nome: lead.nome,
      sindico,
      cidade: lead.cidade,
      estado: lead.estado,
      valorCreditoCentavos: lead.valorCreditoCentavos,
      valorImovelCentavos: lead.valorImovelCentavos,
      consultor: consultorNome,
    },
    links,
  );
}
