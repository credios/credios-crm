import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { cache } from "react";

import { leads as leadsTable, mensagensTemplate } from "../../../db/schema";
import type { AppUser } from "@/lib/auth/get-app-user";
import { checkPermission } from "@/lib/auth/permissions";
import { cadenciaDoLead, listCadencias } from "@/lib/cadencia/config";
import { nomeDeQuemAssina, prepararMensagem } from "@/lib/cadencia/render";
import { chaveDaTarefa } from "@/lib/cadencia/tipos";
import { buscarCondominio } from "@/lib/condominio/persist";
import { STATUS_LEAD_LABEL } from "@/lib/constants";
import { db } from "@/lib/db";
import { levaLink, motivoMensagemBloqueada } from "@/lib/leads/mensagem-pronta";
import { ehCgi } from "@/lib/produtos";
import { listAllStatuses } from "@/lib/status/queries";
import { clientesSemResposta } from "@/lib/whatsapp/inbox/consultas";

import { doCatalogo, nomeDaMensagem, situacaoDaMensagem } from "./catalogo";
import { fatosDosLeads, type FatosDoLead } from "./fatos";
import { sugerirMensagem } from "./sugestao";
import type { MensagemDoPainel, PainelMensagens } from "./tipos";

export type LeadCompleto = typeof leadsTable.$inferSelect;

export type PainelDoLead = { painel: PainelMensagens; fatos: FatosDoLead };

/**
 * Tudo que o painel de mensagens de UM lead mostra: a sugerida agora, as desta
 * etapa e as outras, já com os dados do cliente. É a mesma leitura para o menu
 * da ficha, o Próximo passo e a Minha mesa. Não cria link nem grava nada.
 */
export async function montarPainel(lead: LeadCompleto, usuario: AppUser): Promise<PainelDoLead> {
  const cgi = ehCgi(lead);
  const [modelos, cadencias, statuses, esperando, assina, condominio] = await Promise.all([
    db
      .select()
      .from(mensagensTemplate)
      .where(and(eq(mensagensTemplate.ativa, true), eq(mensagensTemplate.produto, lead.produto)))
      .orderBy(asc(mensagensTemplate.ordem), asc(mensagensTemplate.nome)),
    listCadencias().catch(() => []),
    listAllStatuses().catch(() => []),
    clientesSemResposta({ leadId: lead.id, whatsapp: lead.whatsapp }),
    nomeDeQuemAssina(lead.consultorId, usuario),
    cgi ? null : buscarCondominio(lead.id).catch(() => null),
  ]);
  const doLead = (await fatosDosLeads([lead], { cadencias, esperando })).get(lead.id)!;

  const mensagens: MensagemDoPainel[] = [];
  for (const m of modelos) {
    const texto = await prepararMensagem(lead, m.id, assina, {
      previa: true,
      conteudos: new Map([[m.id, m.conteudo]]),
      dados: {
        sindico: condominio?.sindicoNome ?? null,
        reuniao: doLead.reuniao,
        conversa: doLead.conversa,
      },
    });
    if (texto == null) continue;
    const item = doCatalogo(m.id);
    mensagens.push({
      id: m.id,
      nome: nomeDaMensagem(m.nome),
      situacao: situacaoDaMensagem(m),
      daEtapa: (m.statusAplicavel ?? []).includes(lead.status),
      quandoUsar: item?.quandoUsar ?? null,
      dica: item?.dica ?? null,
      texto,
      levaLink: levaLink(m.conteudo),
      bloqueio: motivoMensagemBloqueada(m.conteudo, {
        podeGerarLinks: cgi,
        conversouComHeloisa: !!doLead.conversa,
      }),
    });
  }

  const s = sugerirMensagem(doLead.fatos);
  const chave = chaveDaTarefa(lead);
  // A sugerida pode ter sido desligada pelo admin: aí não há sugestão de texto.
  const existe = s?.mensagemId
    ? mensagens.some((m) => m.id === s.mensagemId && !m.bloqueio)
    : false;
  return {
    fatos: doLead,
    painel: {
      leadId: lead.id,
      leadNome: lead.nome,
      whatsapp: lead.whatsapp,
      statusRotulo:
        statuses.find((x) => x.key === lead.status)?.label ??
        STATUS_LEAD_LABEL[lead.status] ??
        lead.status,
      podeRegistrar: checkPermission(usuario, "interacao.create", {
        type: "lead",
        consultorId: lead.consultorId,
      }),
      isAdmin: usuario.perfil === "admin",
      tarefa: chave
        ? {
            chave,
            mensagemId:
              cadenciaDoLead(cadencias, lead)?.passos[lead.cadenciaPasso ?? -1]?.templateId ?? null,
          }
        : null,
      esperandoDesde: doLead.esperandoDesde?.toISOString() ?? null,
      sugestao:
        s && (existe || !s.mensagemId)
          ? { mensagemId: s.mensagemId, motivo: s.motivo, abrirEm: s.abrirEm ?? null }
          : null,
      mensagens,
      geradoEm: new Date().toISOString(),
    },
  };
}

/** Uma leitura por página: o cabeçalho e o Próximo passo da ficha usam a mesma. */
export const painelDaFicha = cache(
  async (lead: LeadCompleto, usuario: AppUser): Promise<PainelDoLead | null> => {
    try {
      return await montarPainel(lead, usuario);
    } catch (e) {
      console.error("[mensagens] painel falhou:", e);
      return null;
    }
  },
);
