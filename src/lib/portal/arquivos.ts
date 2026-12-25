// Regras dos arquivos que o cliente manda pela página. Puro (o navegador e o
// servidor usam as mesmas). O bucket `documentos-leads` aceita os mesmos tipos
// e o mesmo tamanho.

export const TAMANHO_MAXIMO = 25 * 1024 * 1024;
/** A Vercel recusa corpo acima de ~4,5 MB: maior que isto só vai pelo envio direto. */
export const TAMANHO_MAXIMO_PELO_SERVIDOR = 4 * 1024 * 1024;

const MIME_POR_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
  webp: "image/webp",
  pdf: "application/pdf",
};

const EXT_POR_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function extensao(nome: string): string {
  return nome.includes(".") ? nome.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
}

/** Tipo aceito do arquivo; celular às vezes manda vazio → vale a extensão. */
export function mimeAceito(nome: string, tipo: string): string | null {
  if (EXT_POR_MIME[tipo]) return tipo;
  return MIME_POR_EXT[extensao(nome)] ?? null;
}

export function extensaoDoMime(mime: string): string {
  return EXT_POR_MIME[mime] ?? "bin";
}

export const FORMATO_NAO_ACEITO = "Este formato não abre aqui. Mande em PDF ou foto (JPG, PNG, HEIC).";
export const ARQUIVO_GRANDE = "O arquivo passa de 25 MB. Tente uma foto ou um PDF menor.";

const RE_CAMINHO = /^([0-9a-f-]{36})\/([a-z0-9_]{1,40})\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;

/** O caminho foi criado por nós para este lead? Devolve a chave do documento. */
export function tipoDoCaminho(caminho: string, leadId: string): string | null {
  const m = RE_CAMINHO.exec(caminho);
  return m && m[1] === leadId ? m[2]! : null;
}
