import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { and, eq, sql } from "drizzle-orm";

import { interacoes } from "../../../../db/schema";
import { db } from "@/lib/db";
import { chaveLigadaPara } from "@/lib/whatsapp/chaves";
import { enviarVozWhatsApp, subirMidiaWhatsApp } from "@/lib/whatsapp/meta";

import { arquivoDoAudio, conteudoDoAudio, ehAudioId, type AudioId, type VersaoAudio } from "./roteiros";

/**
 * Áudios com a voz do Gabriel. Ligados para todos desde 28/12/2026 (owner).
 * AUDIOS_VOZ=off desliga; uma lista de telefones limita a esses números.
 */
export function vozLigada(telefone: string): boolean {
  const v = (process.env.AUDIOS_VOZ ?? "").trim();
  return !v || chaveLigadaPara(v, telefone);
}

/** Manda a mensagem de voz pelo número da Heloísa e guarda na conversa do lead. */
export async function enviarAudioDaHeloisa(leadId: string, telefone: string, audio: AudioId, mediaId: string): Promise<boolean> {
  const env = await enviarVozWhatsApp(telefone, mediaId);
  if (!env.ok) {
    console.error("[audios] não saiu:", audio, env.status, env.error);
    return false;
  }
  await db.insert(interacoes).values({
    leadId,
    autorId: null,
    tipo: "whatsapp_enviado",
    conteudo: conteudoDoAudio(audio, "heloisa"),
    metadata: { canal: "whatsapp_ia", automatico: true, audio, wamid: env.id ?? null } as never,
  });
  return true;
}

export function bytesDoAudio(id: AudioId, versao: VersaoAudio): Promise<Buffer> {
  return readFile(path.join(process.cwd(), "assets/audios", arquivoDoAudio(id, versao)));
}

/**
 * Sobe o áudio ao Meta ANTES de escrever ao cliente: se não der, a conversa sai
 * só em texto e ninguém fica esperando um áudio que não vem.
 */
export async function subirAudio(id: AudioId, versao: VersaoAudio, de?: string): Promise<string | null> {
  try {
    const bytes = await bytesDoAudio(id, versao);
    const r = await subirMidiaWhatsApp({ bytes, mime: "audio/ogg", nome: arquivoDoAudio(id, versao) }, de);
    return r.ok ? r.mediaId : null;
  } catch (e) {
    console.error("[audios] não deu para preparar:", id, e);
    return null;
  }
}

/** Tudo o que ele escreveu (ou falou) para a Heloísa. */
export async function textosDoCliente(leadId: string): Promise<string> {
  const rows = await db
    .select({ conteudo: interacoes.conteudo })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "whatsapp_recebido"),
        sql`${interacoes.metadata} ->> 'canal' = 'whatsapp_ia'`,
      ),
    );
  return rows.map((r) => r.conteudo ?? "").join("\n");
}

/** Os que este cliente já recebeu, pelo número da Heloísa ou por um de consultor. */
export async function audiosEnviados(p: { leadId: string; telefone?: string | null }): Promise<AudioId[]> {
  const chave = (p.telefone ?? "").replace(/\D/g, "").slice(-8);
  const rows = (await db.execute(sql`
    SELECT metadata ->> 'audio' AS audio FROM public.interacoes
    WHERE lead_id = ${p.leadId}::uuid AND tipo = 'whatsapp_enviado'
      AND (metadata ->> 'canal') = 'whatsapp_ia'
      AND metadata ->> 'audio' IS NOT NULL
      AND coalesce(metadata ->> 'entrega', '') <> 'failed'
    UNION
    SELECT midia ->> 'audio' FROM public.whatsapp_avulsas
    WHERE chave = ${chave} AND direcao = 'enviada'
      AND midia ->> 'audio' IS NOT NULL
      AND coalesce(entrega, '') <> 'failed'
  `)) as unknown as { audio: string | null }[];
  return rows.map((r) => r.audio).filter(ehAudioId);
}
