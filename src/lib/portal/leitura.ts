import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { interacoes, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { ESPERA_PAGINAS_MS, lerDocumentosPendentes, MAX_POR_RODADA, situacaoDocumentos } from "@/lib/documentos/leitura";
import { devolverConferencia } from "@/lib/piloto/conferencia";
import { preAnaliseAutomatica } from "@/lib/pre-analise/gerar";
import { avisarSeDocumentosCompletos, registrarEvento } from "@/lib/whatsapp/alertas";

/** O cliente manda vários arquivos em sequência: lê só depois do último. */
const ESPERA_MS = 20_000;

/** Lê o que chegou, avisa o consultor se completou e gera a pré-análise. */
export async function lerEConferir(leadId: string): Promise<number> {
  // Quem manda tudo de uma vez pode passar de uma rodada de leitura.
  let lidos = 0;
  for (let rodada = 0; rodada < 3; rodada++) {
    const n = await lerDocumentosPendentes(leadId, "portal");
    lidos += n;
    if (n < MAX_POR_RODADA) break;
  }
  if (lidos) await marcarPedidoDePaginas(leadId);
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (lead && (await avisarSeDocumentosCompletos(lead))) {
    await devolverConferencia(leadId);
    await preAnaliseAutomatica(leadId);
  }
  return lidos;
}

/**
 * A matrícula chegou com página faltando: a própria página mostra o recado ao
 * cliente, e aqui fica a hora em que ele foi avisado (uma vez só). Passado o
 * prazo de espera, a matrícula vale como está e o consultor fica sabendo.
 */
async function marcarPedidoDePaginas(leadId: string): Promise<void> {
  const s = await situacaoDocumentos(leadId);
  // Piloto de IA: a página também aponta documento em nome de outra pessoa.
  if (s.deOutraPessoa.length) {
    await registrarEvento(leadId, "Documento em nome de outra pessoa: a página perguntou ao cliente se foi engano.", {
      kind: "piloto_outra_pessoa_avisada",
      doc_ids: s.deOutraPessoa,
      canal: "portal",
    });
  }
  const matricula = s.itens.find((i) => i.key === "matricula");
  if (s.paginasJaPedidas || !matricula?.pendencia?.startsWith("parece que falta")) return;
  await registrarEvento(leadId, `Matrícula: ${matricula.pendencia}. A página de documentos pediu o restante ao cliente.`, {
    kind: "matricula_paginas_pedidas",
    canal: "portal",
  });
}

/**
 * Depois de cada envio (`eventoId` = o "documento recebido" dele). Se outro
 * arquivo foi registrado depois, quem lê é o envio dele.
 */
export async function lerDepoisDoEnvio(leadId: string, eventoId: string): Promise<void> {
  await new Promise((r) => setTimeout(r, ESPERA_MS));
  try {
    const [depois] = await db
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, leadId),
          eq(interacoes.tipo, "documento_recebido"),
          sql`${interacoes.criadoEm} > (select e.criado_em from ${interacoes} e where e.id = ${eventoId})`,
          sql`${interacoes.metadata} ->> 'canal' = 'portal'`,
        ),
      )
      .limit(1);
    if (depois) return;
    await lerEConferir(leadId);
  } catch (e) {
    // O cron da pré-análise passa de novo pelos que ficaram sem leitura.
    console.error("[portal] leitura depois do envio falhou:", e);
  }
}

/**
 * Leads com arquivo da página ainda sem leitura (a função caiu antes de ler).
 * Usado pelo cron: só o que chegou entre 10 minutos e 24 horas atrás.
 */
export async function leadsComArquivoSemLeitura(limite: number): Promise<string[]> {
  const rows = (await db.execute(sql`
    SELECT d.lead_id
    FROM public.lead_documentos d
    WHERE d.origem = 'portal'
      AND d.tipo <> 'fotos_imovel'
      AND d.created_at > now() - interval '24 hours'
      AND NOT EXISTS (
        SELECT 1 FROM public.interacoes i
        WHERE i.lead_id = d.lead_id AND i.tipo::text = 'evento_sistema'
          AND i.metadata ->> 'kind' = 'documento_lido'
          AND i.metadata ->> 'doc_id' = d.id::text
      )
    GROUP BY d.lead_id
    HAVING max(d.created_at) < now() - interval '10 minutes'
    ORDER BY max(d.created_at)
    LIMIT ${limite}
  `)) as unknown as { lead_id: string }[];
  return rows.map((r) => r.lead_id);
}

/**
 * Leads em que já passou o prazo de espera pelas páginas da matrícula (ou pela
 * troca do documento em nome de outra pessoa, no piloto de IA) e a documentação ainda não foi dada como completa. Sem isto, só um arquivo novo
 * faria a conferência rodar de novo.
 */
export async function leadsComEsperaDePaginasVencida(limite: number): Promise<string[]> {
  const agora = Date.now();
  const rows = (await db.execute(sql`
    SELECT DISTINCT p.lead_id
    FROM public.interacoes p
    WHERE p.tipo::text = 'evento_sistema'
      AND p.metadata ->> 'kind' IN ('matricula_paginas_pedidas', 'piloto_outra_pessoa_avisada')
      AND p.criado_em < ${new Date(agora - ESPERA_PAGINAS_MS).toISOString()}::timestamptz
      AND p.criado_em > ${new Date(agora - ESPERA_PAGINAS_MS - 24 * 3_600_000).toISOString()}::timestamptz
      AND NOT EXISTS (
        SELECT 1 FROM public.interacoes c
        WHERE c.lead_id = p.lead_id AND c.tipo::text = 'evento_sistema'
          AND c.metadata ->> 'kind' = 'alerta_documentos_completos'
      )
    LIMIT ${limite}
  `)) as unknown as { lead_id: string }[];
  return rows.map((r) => r.lead_id);
}
