import "server-only";

import { and, eq, gt, sql } from "drizzle-orm";

import { interacoes, leads as leadsTable, mensagensTemplate } from "../../../db/schema";
import { cadenciaDoStatus } from "@/lib/cadencia/config";
import { avancarPasso, reagendarPorInteracao } from "@/lib/cadencia/engine";
import { mensagemCumpreTarefa } from "@/lib/cadencia/tipos";
import { db } from "@/lib/db";
import { resolveSlaAlertsForLead } from "@/lib/sla/check";
import { cederVezAoHumano } from "@/lib/whatsapp/handoff";
import { reconhecerMensagem, type Reconhecida } from "@/lib/whatsapp/inbox/reconhecer";

import { nomeDaMensagem, porCodigo } from "./catalogo";

// O registro de uma mensagem enviada pelo WhatsApp do consultor. Um caminho só
// para a ficha, o Próximo passo, a Minha mesa e o "Já enviei"; a cópia que vem
// do celular (inbox/ficha.ts) usa `envioRecente` e `tarefaDaMensagem`.

/** O mesmo texto registrado duas vezes neste intervalo é um envio só. */
export const MESMO_ENVIO_MS = 12 * 60 * 60 * 1000;

/**
 * O CRM troca o texto da tarefa por estes quando cabem melhor (`sugerirMensagem`):
 * faltou à reunião, ou está há muito tempo sem contato. Valem como a da tarefa.
 */
const EQUIVALENTES = [porCodigo("7").id, porCodigo("19").id, porCodigo("C6").id];

type LeadDoEnvio = typeof leadsTable.$inferSelect;

/**
 * De onde veio o registro recente deste mesmo texto para o lead: `ficha` (pelos
 * botões do CRM) ou `celular` (a cópia do número acompanhado). Null = não há.
 */
export async function envioRecente(
  leadId: string,
  templateId: string,
): Promise<"ficha" | "celular" | null> {
  const daFicha = sql<boolean>`(${interacoes.metadata} ->> 'template_id' = ${templateId})`;
  const doCelular = sql<boolean>`exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof(${interacoes.metadata} -> 'modelos') = 'array'
        then ${interacoes.metadata} -> 'modelos' else '[]'::jsonb end) m
    where m ->> 'id' = ${templateId}
      and (m ->> 'em')::timestamptz > now() - interval '12 hours')`;
  const rows = await db
    .select({ daFicha: sql<boolean | null>`${daFicha}` })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_enviado"),
        gt(interacoes.criadoEm, new Date(Date.now() - MESMO_ENVIO_MS)),
        sql`(${daFicha} or ${doCelular})`,
      ),
    );
  if (rows.length === 0) return null;
  return rows.some((r) => r.daFicha) ? "ficha" : "celular";
}

/**
 * Qual mensagem pronta é este texto, entre as do produto (as desativadas também:
 * o consultor pode ter um texto antigo salvo no celular). Falhou, não reconhece:
 * conta como um contato qualquer.
 */
export async function mensagemReconhecida(
  texto: string | null,
  produto: string,
): Promise<Reconhecida | null> {
  if (!texto) return null;
  try {
    const modelos = await db
      .select({
        id: mensagensTemplate.id,
        nome: mensagensTemplate.nome,
        conteudo: mensagensTemplate.conteudo,
        ativa: mensagensTemplate.ativa,
      })
      .from(mensagensTemplate)
      .where(eq(mensagensTemplate.produto, produto));
    const r = reconhecerMensagem(texto, modelos);
    return r && { ...r, nome: nomeDaMensagem(r.nome) };
  } catch (e) {
    console.error("[mensagens] reconhecimento falhou:", e);
    return null;
  }
}

/**
 * A tarefa que esta mensagem conclui, se for o caso. `peloBotao`: saiu do botão
 * da própria tarefa, que pode ter trocado o texto por um mais adequado ao
 * momento, ou aberto a conversa sem texto. Aí a tarefa de mensagem está feita.
 */
export async function tarefaDaMensagem(
  lead: Pick<LeadDoEnvio, "status" | "produto" | "cadenciaPasso">,
  templateId: string | null,
  peloBotao = false,
): Promise<{ passo: number; titulo: string } | null> {
  if (lead.cadenciaPasso == null) return null;
  const passo = (await cadenciaDoStatus(lead.status, lead.produto))?.passos[lead.cadenciaPasso];
  if (!passo) return null;
  // Numa tarefa de ligar, a retomada só vale quando sai do "não atendeu".
  const cumpre =
    (peloBotao && passo.tipo === "mensagem") ||
    mensagemCumpreTarefa(passo, templateId, peloBotao || passo.tipo === "mensagem" ? EQUIVALENTES : []);
  return cumpre ? { passo: lead.cadenciaPasso, titulo: passo.titulo } : null;
}

export type Envio = {
  lead: LeadDoEnvio;
  usuarioId: string;
  /** Null = conversa aberta sem texto pronto. */
  templateId: string | null;
  texto: string | null;
  /** Saiu do botão da tarefa (ver `tarefaDaMensagem`). */
  daTarefa: boolean;
  jaEnviei: boolean;
};

/**
 * Registra o envio na ficha, com os efeitos de qualquer contato do consultor
 * (último contato, alertas, Heloísa) e a tarefa: feita, se era esta mensagem;
 * mais 2 dias, se foi outra coisa.
 */
export async function registrarEnvio(e: Envio): Promise<{ avancou: boolean; jaRegistrada: boolean }> {
  const { lead, templateId } = e;
  const repetida = !!templateId && (await envioRecente(lead.id, templateId)) !== null;
  // "Já enviei" depois de a cópia do celular ter chegado: nada a somar.
  if (e.jaEnviei && repetida) return { avancou: false, jaRegistrada: true };
  const [modelo] = templateId
    ? await db
        .select({ nome: mensagensTemplate.nome })
        .from(mensagensTemplate)
        .where(eq(mensagensTemplate.id, templateId))
        .limit(1)
    : [];
  const nome = modelo ? nomeDaMensagem(modelo.nome) : null;
  // A mesma mensagem aberta de novo (o WhatsApp não carregou) não faz duas tarefas.
  const tarefa =
    repetida && !e.daTarefa ? null : await tarefaDaMensagem(lead, templateId, e.daTarefa);
  const agora = new Date();

  await db.insert(interacoes).values({
    leadId: lead.id,
    autorId: e.usuarioId,
    tipo: "whatsapp_enviado",
    // Curto na timeline; o texto inteiro fica no registro.
    conteudo: nome
      ? `Mensagem “${nome}” enviada pelo WhatsApp.`
      : "Contato por WhatsApp, sem mensagem pronta.",
    metadata: {
      ...(templateId
        ? { template_id: templateId, ...(nome ? { template_nome: nome } : {}), mensagem: e.texto }
        : { livre: true }),
      ...(tarefa ? { cadencia: true, cadencia_passo: tarefa.passo, passo_titulo: tarefa.titulo } : {}),
      ...(e.jaEnviei ? { ja_enviei: true } : {}),
    } as never,
    criadoEm: agora,
  });
  await db.update(leadsTable).set({ ultimoContato: agora }).where(eq(leadsTable.id, lead.id));
  await resolveSlaAlertsForLead(lead.id);
  await cederVezAoHumano(lead.id, "contato_manual");
  const avancou = tarefa ? await avancarPasso(lead, "executou") : false;
  if (!avancou) await reagendarPorInteracao(lead.id);
  return { avancou, jaRegistrada: false };
}
