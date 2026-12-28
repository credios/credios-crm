import "server-only";

import crypto from "node:crypto";

import sharp from "sharp";

import { ARQUIVO_GRANDE, TAMANHO_MAXIMO } from "@/lib/portal/arquivos";
import { createAdminClient, DOCUMENTOS_BUCKET } from "@/lib/supabase/admin";
import { removerMidiaAvulsa } from "@/lib/whatsapp/midia";

import { FOTO_MAXIMA_META, nomeDoAnexo, tipoPelosBytes } from "./anexos";

/** Arquivo que a tela já subiu para o armazenamento, a caminho do WhatsApp. */
export type AnexoRecebido = { caminho: string; nome: string };

export type AnexoPronto = { storagePath: string; mime: string; nome: string; bytes: Uint8Array };

type Recusa = { status: number; erro: string };

/**
 * Foto que o Meta aceita: JPG ou PNG comum, até 5 MB. As que já servem vão como
 * estão; WebP, foto grande e cor de gráfica (CMYK, 16 bits) viram JPG.
 */
async function fotoParaMeta(bytes: Buffer, mime: string): Promise<{ bytes: Buffer; mime: string } | null> {
  try {
    const info = await sharp(bytes).metadata();
    const serve = mime !== "image/webp" && info.space !== "cmyk" && info.depth === "uchar";
    if (serve && bytes.byteLength <= FOTO_MAXIMA_META) return { bytes, mime };
    for (const lado of [4000, 2400]) {
      const jpeg = await sharp(bytes)
        .rotate()
        .resize({ width: lado, height: lado, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .toColourspace("srgb")
        .jpeg({ quality: 85 })
        .toBuffer();
      if (jpeg.byteLength <= FOTO_MAXIMA_META) return { bytes: jpeg, mime: "image/jpeg" };
    }
  } catch (e) {
    console.error("[whatsapp/anexo] foto não abriu:", e);
  }
  return null;
}

/**
 * Lê o arquivo do armazenamento, confere pelo conteúdo o que ele é e deixa a
 * foto no formato do Meta. Recusou, o arquivo é apagado.
 */
export async function prepararAnexo(a: AnexoRecebido): Promise<{ anexo: AnexoPronto } | Recusa> {
  const storage = createAdminClient().storage.from(DOCUMENTOS_BUCKET);
  const { data, error } = await storage.download(a.caminho);
  if (error || !data) return { status: 409, erro: "O arquivo não chegou inteiro. Tente de novo." };
  const original = Buffer.from(await data.arrayBuffer());

  const recusar = async (status: number, erro: string): Promise<Recusa> => {
    await removerMidiaAvulsa(a.caminho);
    return { status, erro };
  };
  if (original.byteLength > TAMANHO_MAXIMO) return recusar(413, ARQUIVO_GRANDE);
  const tipo = tipoPelosBytes(original);
  if (!tipo) return recusar(415, "Esse arquivo não é uma foto nem um PDF que dê para abrir.");
  if (tipo === "application/pdf") {
    return { anexo: { storagePath: a.caminho, mime: tipo, nome: nomeDoAnexo(a.nome, tipo), bytes: original } };
  }

  const foto = await fotoParaMeta(original, tipo);
  if (!foto) return recusar(415, "Não deu para abrir essa foto. Tente outra ou mande em PDF.");
  const nome = nomeDoAnexo(a.nome, foto.mime);
  if (foto.bytes === original) {
    return { anexo: { storagePath: a.caminho, mime: foto.mime, nome, bytes: original } };
  }
  // Na conversa fica a mesma foto que o cliente recebeu.
  const convertida = `${a.caminho.slice(0, a.caminho.lastIndexOf("/"))}/${crypto.randomUUID()}.jpg`;
  const { error: falhou } = await storage.upload(convertida, new Uint8Array(foto.bytes), {
    contentType: foto.mime,
    upsert: false,
  });
  if (falhou) {
    console.error("[whatsapp/anexo] guardar a foto convertida falhou:", falhou);
    return recusar(502, "Não foi possível preparar a foto agora. Tente de novo.");
  }
  await removerMidiaAvulsa(a.caminho);
  return { anexo: { storagePath: convertida, mime: foto.mime, nome, bytes: foto.bytes } };
}
