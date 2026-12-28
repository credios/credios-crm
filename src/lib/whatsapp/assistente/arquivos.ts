import "server-only";

import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";

import { interacoes, leadDocumentos, whatsappAvulsas, whatsappConversas } from "../../../../db/schema";
import { db } from "@/lib/db";
import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";
import { midiaGuardavel } from "@/lib/whatsapp/midia";

// Arquivos que o cliente mandou no número do consultor: já estão guardados com
// a conversa (inbox/avulsas.ts). Numa conversa com o assistente ligado, uma
// cópia vai para os documentos do lead, onde a leitura identifica cada um. Vale
// também para o que chegou ANTES de ligar.

const DIAS = 60;

/** Onde o arquivo da conversa fica nos documentos do lead (sempre o mesmo caminho). */
export function caminhoNaFicha(leadId: string, storagePath: string): string {
  return `${leadId}/whatsapp/${storagePath.split("/").pop()}`;
}

type Arquivo = { storagePath: string; mime: string; nome?: string | null };

async function levar(leadId: string, a: Arquivo): Promise<boolean> {
  const destino = caminhoNaFicha(leadId, a.storagePath);
  const { error } = await createAdminClient().storage.from(DOCUMENTOS_BUCKET).copy(a.storagePath, destino);
  // "Já existe" = outra resposta copiou agora; quem registra é decidido abaixo.
  if (error && !/exist|duplicate/i.test(error.message)) {
    console.error("[assistente] copiar arquivo falhou:", error);
    return false;
  }
  const rotulo = a.mime === "application/pdf" ? "PDF enviado pelo WhatsApp" : "Foto enviada pelo WhatsApp";
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`arquivo:${destino}`}, 0))`);
    const [ja] = await tx
      .select({ id: leadDocumentos.id })
      .from(leadDocumentos)
      .where(eq(leadDocumentos.storagePath, destino))
      .limit(1);
    if (ja) return;
    await tx.insert(leadDocumentos).values({
      leadId,
      tipo: "whatsapp",
      categoria: "whatsapp",
      rotulo,
      storagePath: destino,
      filenameOriginal: (a.nome ?? `${rotulo}.${destino.split(".").pop()}`).slice(0, 300),
      mime: a.mime,
      origem: "whatsapp",
    });
    await tx.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "documento_recebido",
      conteudo: `Documento recebido pelo WhatsApp: ${rotulo}${a.nome ? ` (${a.nome})` : ""}`,
      metadata: { tipo: "whatsapp", categoria: "whatsapp", storagePath: destino } as never,
    });
  });
  return true;
}

/**
 * Leva para a ficha os arquivos da conversa que ainda não estão lá. Com
 * `mensagemId`, só o daquela mensagem. O que o consultor já tinha guardado e
 * apagado da ficha não volta: a mensagem já foi registrada como recebida.
 */
export async function levarArquivosParaFicha(p: {
  numero: string;
  chave: string;
  leadId: string;
  mensagemId?: string;
}): Promise<void> {
  const [conversa] = await db
    .select({ excluidaEm: whatsappConversas.excluidaEm })
    .from(whatsappConversas)
    .where(and(eq(whatsappConversas.numero, p.numero), eq(whatsappConversas.chave, p.chave)))
    .limit(1);
  const desde = new Date(Math.max(Date.now() - DIAS * 86_400_000, conversa?.excluidaEm?.getTime() ?? 0));
  const [rows, registrados] = await Promise.all([
    db
      .select({ midia: whatsappAvulsas.midia })
      .from(whatsappAvulsas)
      .where(
        and(
          eq(whatsappAvulsas.numero, p.numero),
          eq(whatsappAvulsas.chave, p.chave),
          eq(whatsappAvulsas.direcao, "recebida"),
          isNotNull(whatsappAvulsas.midia),
          gte(whatsappAvulsas.criadoEm, desde),
          p.mensagemId ? eq(whatsappAvulsas.id, p.mensagemId) : undefined,
        ),
      )
      .orderBy(desc(whatsappAvulsas.criadoEm))
      .limit(60),
    db
      .select({ caminho: sql<string | null>`${interacoes.metadata} ->> 'storagePath'` })
      .from(interacoes)
      .where(and(eq(interacoes.leadId, p.leadId), eq(interacoes.tipo, "documento_recebido"))),
  ]);
  const ja = new Set(registrados.map((r) => r.caminho));
  // Na ordem em que chegaram: o PDF por tipo junta as fotos nessa ordem.
  for (const { midia } of rows.reverse()) {
    if (!midia?.storagePath || !midiaGuardavel(midia.mime) || ja.has(caminhoNaFicha(p.leadId, midia.storagePath))) continue;
    await levar(p.leadId, midia).catch((e) => console.error("[assistente] guardar arquivo falhou:", e));
  }
}
