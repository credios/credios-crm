import "server-only";

import { and, desc, eq, or, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { situacaoDocumentos } from "@/lib/documentos/leitura";
import { dentroHorarioComercial } from "@/lib/horario-comercial";
import { quemFala } from "@/lib/leads/numero-consultor";
import { noPiloto } from "@/lib/piloto/ia";
import {
  msgConferencia,
  msgDocumentosCompletos,
  MODELO_ANDAMENTO,
  textoAndamento,
} from "@/lib/piloto/mensagens";
import { DIAS_LINK_PILOTO, MAX_TENTATIVAS_AVISO, podeTentarDeNovo } from "@/lib/piloto/regras";
import { generatePortalToken, portalUrl } from "@/lib/portal/token";
import { comArtigo } from "@/lib/promessas/texto";
import { consultorDoLead } from "@/lib/sdr/fluxo";
import { isSystemTerminal } from "@/lib/status/canonical";
import { alertarEquipe, registrarEvento } from "@/lib/whatsapp/alertas";
import { cabeProximosPassos } from "@/lib/whatsapp/audios/regras";
import { audiosEnviados, enviarAudioDaHeloisa, subirAudio, textosDoCliente, vozLigada } from "@/lib/whatsapp/audios/servidor";
import { contatoBloqueado } from "@/lib/whatsapp/bloqueio";
import { consultorFezContato } from "@/lib/whatsapp/handoff";
import { janela24hAberta } from "@/lib/whatsapp/janela";
import { enviarTemplateWhatsApp, enviarTextoWhatsApp } from "@/lib/whatsapp/meta";

// A ponte entre quem confere os documentos e a Heloísa: depois que o cliente
// para de enviar (pela página ou pelo WhatsApp), ele recebe UMA mensagem com o
// que chegou, o que precisa vir de novo e o que falta. Só no piloto de
// atendimento por IA. Quem chama: a leitura da página, a conversa do WhatsApp e
// o cron do piloto (src/app/api/cron/piloto-ia).

type Lead = typeof leads.$inferSelect;

export const primeiroNome = (l: { nome: string | null }) => l.nome?.trim().split(/\s+/)[0] ?? "";

/**
 * Pode escrever agora a este cliente do piloto? Vale para toda mensagem que sai
 * sem ele ter perguntado: conferência, lembrete e andamento.
 */
export async function podeEscrever(lead: Lead): Promise<boolean> {
  return (
    !!lead.whatsapp &&
    !isSystemTerminal(lead.status) &&
    (await noPiloto(lead)) &&
    !(await contatoBloqueado(lead.whatsapp)) &&
    !(await consultorFezContato(lead.id))
  );
}

/** Link do cliente: sufixo para o botão do modelo e o endereço inteiro. */
export async function linkDoCliente(leadId: string): Promise<{ token: string; url: string }> {
  const { token } = await generatePortalToken(leadId, null, DIAS_LINK_PILOTO);
  return { token, url: portalUrl(token) };
}

/** O cliente já recebeu o link (na conversa ou no botão do lembrete) ou já usou a página? */
async function conheceOLink(leadId: string): Promise<boolean> {
  const [r] = await db
    .select({ id: interacoes.id })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        or(
          and(
            eq(interacoes.tipo, "whatsapp_enviado"),
            sql`(${interacoes.conteudo} like '%/portal/%' or ${interacoes.metadata} ->> 'piloto_lembrete' is not null)`,
          ),
          and(eq(interacoes.tipo, "documento_recebido"), sql`${interacoes.metadata} ->> 'canal' = 'portal'`),
        ),
      ),
    )
    .limit(1);
  return !!r;
}

/** Grava a mensagem na conversa do lead, com o resultado do envio. */
export async function gravarEnvio(
  leadId: string,
  texto: string,
  env: { ok: boolean; status: number; id?: string },
  tag: Record<string, unknown>,
): Promise<void> {
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "whatsapp_enviado",
    conteudo: texto,
    metadata: {
      canal: "whatsapp_ia",
      automatico: true,
      wamid: env.id ?? null,
      ...(env.ok ? {} : { entrega: "failed", entrega_erro: `envio ${env.status}` }),
      ...tag,
    } as never,
  });
}

/** Retrato da conferência: enquanto não muda, o cliente não ouve de novo. */
export function retrato(
  itens: { key: string; ok: boolean; pendencia: string | null }[],
  semLugar: { id: string; motivo: string }[] = [],
): string {
  return [
    ...itens.map((i) => `${i.key}:${i.ok ? "ok" : (i.pendencia ?? "falta")}`),
    ...semLugar.map((a) => `${a.id}:${a.motivo}`),
  ].join("|");
}

/**
 * O aviso não saiu: o registro na ficha passa a dizer isso e o cron tenta de
 * novo em 1 hora. Na terceira falha, quem avisa o cliente é o consultor.
 */
export async function marcarFalha(lead: Lead, eventoId: string, falhasAntes: number, oQue: string): Promise<void> {
  await db
    .update(interacoes)
    .set({
      conteudo: `Mensagem da Heloísa que não saiu: ${oQue}`,
      metadata: sql`${interacoes.metadata} || '{"falhou": true}'::jsonb`,
    })
    .where(eq(interacoes.id, eventoId));
  if (falhasAntes + 1 < MAX_TENTATIVAS_AVISO) return;
  await alertarEquipe(lead, "piloto_aviso_falhou", "", `Era para contar: ${oQue}`, {
    ouviu: "Ele ainda não sabe disso. Fale com ele pelo seu WhatsApp.",
  });
}

/** Reserva o envio deste retrato. Null = já foi dito, outra execução pegou ou falhou há pouco. */
async function reservar(
  leadId: string,
  foto: string,
  conteudo: string,
  completo: boolean,
): Promise<{ id: string; falhas: number } | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`piloto-conferencia:${leadId}`}))`);
    const eventos = await tx
      .select({
        foto: sql<string>`${interacoes.metadata} ->> 'retrato'`,
        falhou: sql<boolean>`${interacoes.metadata} ->> 'falhou' is not null`,
        em: interacoes.criadoEm,
      })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, leadId),
          eq(interacoes.tipo, "evento_sistema"),
          sql`${interacoes.metadata} ->> 'kind' = 'piloto_conferencia'`,
        ),
      )
      .orderBy(desc(interacoes.criadoEm))
      .limit(20);
    if (eventos.find((e) => !e.falhou)?.foto === foto) return null;
    const falhas = eventos.filter((e) => e.falhou && e.foto === foto).map((e) => e.em);
    if (!podeTentarDeNovo(falhas)) return null;
    const [novo] = await tx
      .insert(interacoes)
      .values({
        leadId,
        autorId: null,
        tipo: "evento_sistema",
        conteudo,
        metadata: { kind: "piloto_conferencia", retrato: foto, completo, automatico: true } as never,
      })
      .returning({ id: interacoes.id });
    return novo ? { id: novo.id, falhas: falhas.length } : null;
  });
}

/** O cliente foi avisado agora: conta o prazo para aceitar o documento como está. */
async function contarPrazoDoAviso(leadId: string, s: Awaited<ReturnType<typeof situacaoDocumentos>>): Promise<void> {
  if (s.deOutraPessoa.length) {
    await registrarEvento(leadId, "Documento em nome de outra pessoa: a Heloísa perguntou ao cliente se foi engano.", {
      kind: "piloto_outra_pessoa_avisada",
      doc_ids: s.deOutraPessoa,
    });
  }
  const matricula = s.itens.find((i) => i.key === "matricula");
  if (!s.paginasJaPedidas && matricula?.pendencia?.startsWith("parece que falta")) {
    await registrarEvento(leadId, `Matrícula: ${matricula.pendencia}. A Heloísa pediu o restante ao cliente.`, {
      kind: "matricula_paginas_pedidas",
    });
  }
}

/** O áudio do Gabriel que fecha a etapa dos documentos. Sem ele, o texto já disse tudo. */
async function mandarChegouTudo(lead: Lead, fone: string): Promise<void> {
  try {
    if (!vozLigada(fone)) return;
    const [enviados, tudoDele] = await Promise.all([
      audiosEnviados({ leadId: lead.id, telefone: fone }),
      textosDoCliente(lead.id),
    ]);
    if (!cabeProximosPassos({ enviados, tudoDele, agora: new Date() })) return;
    const mediaId = await subirAudio("proximos_passos", "heloisa");
    if (mediaId) await enviarAudioDaHeloisa(lead.id, fone, "proximos_passos", mediaId);
  } catch (e) {
    console.error("[piloto] áudio do fim dos documentos falhou:", e);
  }
}

/**
 * Conta ao cliente o resultado da conferência. Dentro das 24 horas da última
 * mensagem dele vai o texto completo. Fora disso, só a notícia de que está tudo
 * completo (modelo aprovado); o que falta ele vê na página, e os lembretes
 * cuidam do resto. Nunca lança.
 */
export async function devolverConferencia(leadId: string): Promise<boolean> {
  try {
    const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
    if (!lead || !(await podeEscrever(lead))) return false;
    const s = await situacaoDocumentos(leadId);
    if (!s.algumRecebido || s.lendo) return false;
    const janela = await janela24hAberta(leadId);
    if (!janela && !s.completo) return false;

    const chegaram = s.itens.filter((i) => i.ok && !i.dispensado).length;
    const conteudo = s.completo
      ? "A Heloísa avisou o cliente de que a documentação está completa."
      : `A Heloísa contou ao cliente o resultado da conferência: ${chegaram} de ${s.itens.length} documentos.`;
    const reserva = await reservar(leadId, retrato(s.itens, s.completo ? [] : s.semLugar), conteudo, s.completo);
    if (!reserva) return false;

    const nome = primeiroNome(lead);
    const consultor = lead.consultorId ? await consultorDoLead(lead.consultorId) : null;
    const quem = consultor ? comArtigo(quemFala(consultor)) : null;
    const fone = lead.whatsapp!.replace(/\D/g, "");

    if (!s.completo) {
      const texto = msgConferencia({
        nome,
        itens: s.itens,
        temLink: await conheceOLink(leadId),
        semLugar: s.semLugar,
      });
      const env = await enviarTextoWhatsApp(fone, texto);
      await gravarEnvio(leadId, texto, env, { piloto_conferencia: true, oferta_documentos: true });
      if (!env.ok) {
        await marcarFalha(lead, reserva.id, reserva.falhas, `chegaram ${chegaram} de ${s.itens.length} documentos.`);
        return false;
      }
      await contarPrazoDoAviso(leadId, s);
      return true;
    }
    const link = await linkDoCliente(leadId);
    const faltaConversa = lead.qualifWhatsappStatus !== "concluida";
    let env: Awaited<ReturnType<typeof enviarTextoWhatsApp>>;
    if (janela) {
      const texto = msgDocumentosCompletos({
        nome,
        quem,
        url: link.url.startsWith("http") ? link.url : null,
        dentroDoHorario: dentroHorarioComercial(),
        faltaConversa,
      });
      env = await enviarTextoWhatsApp(fone, texto);
      await gravarEnvio(leadId, texto, env, { piloto_conferencia: true });
      if (env.ok && !faltaConversa) await mandarChegouTudo(lead, fone);
    } else {
      const vars = { nome: nome || "tudo bem", novidade: faltaConversa
          ? "a sua documentação está completa, e faltam só algumas respostas suas por aqui para o pedido seguir aos bancos"
          : "a sua documentação está completa, e o consultor já pode conferir e enviar o pedido aos bancos",
      };
      env = await enviarTemplateWhatsApp(fone, MODELO_ANDAMENTO, "pt_BR", [vars.nome, vars.novidade], {
        botaoUrlSufixo: link.token,
      });
      await gravarEnvio(leadId, textoAndamento(vars), env, { piloto_conferencia: true });
    }
    if (!env.ok) await marcarFalha(lead, reserva.id, reserva.falhas, "a documentação está completa.");
    return env.ok;
  } catch (e) {
    console.error("[piloto] conferência não enviada:", e);
    return false;
  }
}
