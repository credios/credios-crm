import "server-only";

import crypto from "node:crypto";

import type Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";

import { interacoes, leadDocumentos } from "../../../db/schema";
import { db } from "@/lib/db";
import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";
import { baixarMidiaWhatsApp } from "@/lib/whatsapp/meta";

// Fotos e PDFs que o cliente manda no WhatsApp. Antes a Heloísa respondia
// "pode me mandar por texto?" e o arquivo se perdia (ex.: cliente mandou duas
// propostas aprovadas de outro banco e o lead foi perdido por taxa no mesmo
// dia). Agora: (1) o arquivo vai pros documentos do lead, na categoria
// "Recebidos pelo WhatsApp"; (2) a Heloísa enxerga o conteúdo na resposta.

const MAX_ARQUIVO = 25 * 1024 * 1024; // mesmo teto do portal
// Limite da API é 5 MB por imagem medido no base64 (~4/3 do binário).
const MAX_IMAGEM_IA = Math.floor((5 * 1024 * 1024 * 3) / 4) - 1024;
const MAX_PDF_IA = 10 * 1024 * 1024;

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};
// Fotos de documento: qualquer formato de imagem que o sharp abre (inclui
// HEIC do iPhone quando o libvips tem suporte) vira JPEG normalizado.
const IMAGEM = /^image\//;
/** Lado maior da foto mandada pra IA — o suficiente pra ler documento. */
const LADO_MAX_IA = 1800;

/** Mime sem parâmetros ("image/jpeg; codecs=…" → "image/jpeg"). */
function mimeBase(mime: string): string {
  return mime.split(";")[0]!.trim().toLowerCase();
}

/** O arquivo é documento que vale guardar no lead (foto ou PDF)? */
export function midiaGuardavel(mime: string): boolean {
  return mimeBase(mime) in EXT;
}

/** Pasta, no bucket de documentos, dos arquivos de números sem cadastro. */
export const PASTA_AVULSAS = "whatsapp-avulsas";

/**
 * Foto/PDF de número SEM cadastro ou de número acompanhado (caixa de entrada
 * do WhatsApp): baixa do Meta e guarda em `whatsapp-avulsas/<subpasta>/`, sem
 * documento de lead. Null se o formato/tamanho não serve ou se algo falhou (a
 * mensagem fica sem o arquivo).
 */
export async function salvarMidiaAvulsa(
  subpasta: string,
  mediaId: string,
): Promise<{ storagePath: string; mime: string } | null> {
  const midia = await baixarMidiaWhatsApp(mediaId);
  if (!midia) return null;
  const mime = mimeBase(midia.mime);
  if (!midiaGuardavel(mime) || midia.data.byteLength === 0 || midia.data.byteLength > MAX_ARQUIVO) {
    return null;
  }
  const storagePath = `${PASTA_AVULSAS}/${subpasta.replace(/[^0-9A-Za-z_-]+/g, "/")}/${crypto.randomUUID()}.${EXT[mime]}`;
  const { error } = await createAdminClient()
    .storage.from(DOCUMENTOS_BUCKET)
    .upload(storagePath, new Uint8Array(midia.data), { contentType: mime, upsert: false });
  if (error) {
    console.error("[whatsapp/midia] storage (avulsa) falhou:", error);
    return null;
  }
  return { storagePath, mime };
}

/** Apaga um arquivo guardado por engano (mensagem duplicada). Best-effort. */
export async function removerMidiaAvulsa(storagePath: string): Promise<void> {
  await removerMidiasAvulsas([storagePath]);
}

/**
 * Apaga arquivos da pasta de números sem cadastro / acompanhados (conversa
 * excluída). Só aceita caminhos dessa pasta. Best-effort: falha só loga.
 */
export async function removerMidiasAvulsas(caminhos: string[]): Promise<void> {
  const daPasta = caminhos.filter((c) => c.startsWith(`${PASTA_AVULSAS}/`) && !c.includes(".."));
  for (let i = 0; i < daPasta.length; i += 100) {
    const { error } = await createAdminClient()
      .storage.from(DOCUMENTOS_BUCKET)
      .remove(daPasta.slice(i, i + 100))
      .catch((e: unknown) => ({ error: e }));
    if (error) console.error("[whatsapp/midia] apagar arquivos falhou:", error);
  }
}

/**
 * Baixa do Meta e guarda nos documentos do lead. Retorna o caminho no storage
 * (ou null se não deu — o recebimento segue normal, só sem o arquivo).
 */
export async function salvarMidiaNoLead(
  leadId: string,
  mediaId: string,
  nomeArquivo: string | undefined,
): Promise<{ storagePath: string; mime: string } | null> {
  const midia = await baixarMidiaWhatsApp(mediaId);
  if (!midia) return null;
  const mime = mimeBase(midia.mime);
  if (!midiaGuardavel(mime) || midia.data.byteLength === 0 || midia.data.byteLength > MAX_ARQUIVO) {
    return null;
  }
  const storagePath = `${leadId}/whatsapp/${crypto.randomUUID()}.${EXT[mime]}`;
  const supabase = createAdminClient();
  const { error } = await supabase.storage
    .from(DOCUMENTOS_BUCKET)
    .upload(storagePath, new Uint8Array(midia.data), { contentType: mime, upsert: false });
  if (error) {
    console.error("[whatsapp/midia] storage falhou:", error);
    return null;
  }
  const rotulo = mime === "application/pdf" ? "PDF enviado pelo WhatsApp" : "Foto enviada pelo WhatsApp";
  try {
    await db.insert(leadDocumentos).values({
      leadId,
      tipo: "whatsapp",
      categoria: "whatsapp",
      rotulo,
      storagePath,
      filenameOriginal: (nomeArquivo ?? `${rotulo}.${EXT[mime]}`).slice(0, 300),
      mime,
      tamanhoBytes: midia.data.byteLength,
      origem: "whatsapp",
    });
    await db.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "documento_recebido",
      conteudo: `Documento recebido pelo WhatsApp: ${rotulo}${nomeArquivo ? ` (${nomeArquivo})` : ""}`,
      metadata: { tipo: "whatsapp", categoria: "whatsapp", storagePath } as never,
    });
  } catch (e) {
    await supabase.storage.from(DOCUMENTOS_BUCKET).remove([storagePath]).catch(() => {});
    console.error("[whatsapp/midia] registro falhou:", e);
    return null;
  }
  return { storagePath, mime };
}

type BlocoIA = Anthropic.ImageBlockParam | Anthropic.DocumentBlockParam;

/**
 * Por que o arquivo não virou conteúdo para a IA: `formato` e `tamanho` são do
 * arquivo; `indisponivel` é do armazenamento (vale tentar de novo).
 */
export type MidiaAberta = { bloco: BlocoIA } | { falha: "formato" | "tamanho" | "indisponivel" };

/** Lê o arquivo (imagem ou PDF) do storage e prepara o bloco para a IA. */
export async function abrirMidiaParaIA(
  storagePath: string,
  mime: string,
  maxPdf = MAX_PDF_IA,
): Promise<MidiaAberta> {
  const m = mimeBase(mime);
  if (!IMAGEM.test(m) && m !== "application/pdf") return { falha: "formato" };
  let buf: Buffer;
  try {
    const { data, error } = await createAdminClient().storage
      .from(DOCUMENTOS_BUCKET)
      .download(storagePath);
    if (error || !data) return { falha: "indisponivel" };
    buf = Buffer.from(await data.arrayBuffer());
  } catch (e) {
    console.error("[whatsapp/midia] download falhou:", e);
    return { falha: "indisponivel" };
  }
  try {
    if (m === "application/pdf") {
      if (buf.byteLength > maxPdf) return { falha: "tamanho" };
      return {
        bloco: {
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") },
        },
      };
    }
    // Foto de celular: corrige a rotação (EXIF), reduz o exagero de resolução
    // e converte pra JPEG — cabe no limite da API e lê melhor documento torto.
    const jpeg = await sharp(buf)
      .rotate()
      .resize({ width: LADO_MAX_IA, height: LADO_MAX_IA, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    if (jpeg.byteLength > MAX_IMAGEM_IA) return { falha: "tamanho" };
    return {
      bloco: {
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: jpeg.toString("base64") },
      },
    };
  } catch (e) {
    console.error("[whatsapp/midia] leitura pra IA falhou:", e);
    return { falha: "formato" };
  }
}

/**
 * Bloco de conteúdo pra Heloísa "ver" o arquivo. Null quando não deu (formato,
 * tamanho, armazenamento) — ela recebe só o aviso de que chegou um arquivo.
 */
export async function blocoMidiaParaIA(storagePath: string, mime: string): Promise<BlocoIA | null> {
  const r = await abrirMidiaParaIA(storagePath, mime);
  return "bloco" in r ? r.bloco : null;
}
