// Foto ou PDF que o admin manda pela caixa de entrada. Puro: a tela e o
// servidor usam as mesmas regras (testadas em tests/whatsapp-anexos.test.ts).

import { ARQUIVO_GRANDE, extensaoDoMime, mimeAceito, TAMANHO_MAXIMO } from "@/lib/portal/arquivos";

/** Limite do Meta para a legenda de foto ou arquivo. */
export const LIMITE_LEGENDA = 1024;

/** O Meta recusa foto maior que isto; o servidor reduz antes de mandar. */
export const FOTO_MAXIMA_META = 5 * 1024 * 1024;

/**
 * Tipos do seletor de arquivos. Sem HEIC: o WhatsApp não aceita, e com esta
 * lista o próprio iPhone entrega a foto já em JPG.
 */
export const TIPOS_DO_SELETOR = "image/jpeg,image/png,image/webp,application/pdf";

const HEIC = "O WhatsApp não aceita foto em HEIC, o formato do iPhone. Mande em JPG ou PNG.";
const FORMATO = "Dá para mandar foto (JPG ou PNG) ou PDF.";

export function conferirAnexo(a: { nome: string; mime: string; tamanho: number }): { mime: string } | { erro: string } {
  const mime = mimeAceito(a.nome, a.mime);
  if (!mime) return { erro: FORMATO };
  if (/hei[cf]/.test(mime)) return { erro: HEIC };
  if (!Number.isFinite(a.tamanho) || a.tamanho <= 0) return { erro: "O arquivo está vazio." };
  if (a.tamanho > TAMANHO_MAXIMO) return { erro: ARQUIVO_GRANDE };
  return { mime };
}

/** Onde o arquivo enviado fica no bucket de documentos. */
export function caminhoDoAnexo(numero: string, chave: string, id: string, mime: string): string {
  return `whatsapp-avulsas/${numero}/${chave}/enviadas/${id}.${extensaoDoMime(mime)}`;
}

/** O caminho foi criado por nós para esta conversa deste número? */
export function ehAnexoDaConversa(caminho: string, numero: string, chave: string): boolean {
  const pasta = `whatsapp-avulsas/${numero}/${chave}/enviadas/`;
  return caminho.startsWith(pasta) && /^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/.test(caminho.slice(pasta.length));
}

/** Nome que o cliente vê: sem pasta nem caractere de controle, com a extensão certa. */
export function nomeDoAnexo(nome: string, mime: string): string {
  const ext = extensaoDoMime(mime);
  const base = nome
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .split(/[\\/]/)
    .pop()!
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .trim()
    .slice(0, 120);
  return `${base || (mime === "application/pdf" ? "Documento" : "Foto")}.${ext}`;
}

/** O que os bytes dizem que o arquivo é (o nome e o tipo informado podem mentir). */
export function tipoPelosBytes(b: Uint8Array): string | null {
  const ascii = (de: number, ate: number) => String.fromCharCode(...b.subarray(de, ate));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  // Alguns geradores põem bytes antes do cabeçalho; os leitores aceitam até 1 KB.
  if (ascii(0, 1024).includes("%PDF-")) return "application/pdf";
  return null;
}

/** "340 KB", "2,4 MB". */
export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}
