"use client";

import { useCallback, useRef, useState } from "react";

import {
  ARQUIVO_GRANDE,
  FORMATO_NAO_ACEITO,
  mimeAceito,
  TAMANHO_MAXIMO,
  TAMANHO_MAXIMO_PELO_SERVIDOR,
} from "@/lib/portal/arquivos";

// Envio dos arquivos: cada um vai do aparelho direto para o armazenamento
// (endereço assinado), com progresso, nova tentativa e, se a rede barrar o
// envio direto, pelo nosso servidor. Até três ao mesmo tempo.

const AO_MESMO_TEMPO = 3;

export type Registrado = { id: string; tipo: string; nome: string; tamanho: number };

export type Envio = {
  id: string;
  item: string;
  nome: string;
  tamanho: number;
  /** 0 a 100. */
  progresso: number;
  estado: "enviando" | "erro" | "pronto";
  erro?: string;
  /** Vale tentar de novo (queda de rede), ou o arquivo não serve? */
  repetir?: boolean;
  /** Miniatura da foto, só nesta visita. */
  previa?: string;
  doc?: Registrado;
};

class ErroDeEnvio extends Error {
  constructor(
    mensagem: string,
    readonly repetir: boolean,
    readonly status = 0,
  ) {
    super(mensagem);
  }
}

const SEM_REDE = "A conexão caiu. Toque em “Tentar de novo”.";
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * HEIC (iPhone) e AVIF viram JPEG no próprio aparelho quando ele sabe abrir:
 * assim o banco e a nossa leitura também abrem. Se não souber, vai o original.
 */
async function prepararArquivo(file: File): Promise<File> {
  const heic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
  const avif = file.type === "image/avif" || /\.avif$/i.test(file.name);
  if (!heic && !avif) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const escala = Math.min(1, 4000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const jpeg = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
    if (!jpeg) return file;
    return new File([jpeg], file.name.replace(/\.[a-z0-9]+$/i, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

async function chamar<T>(url: string, corpo: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new ErroDeEnvio(SEM_REDE, true);
  }
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const repetir = res.status >= 500 || res.status === 429 || res.status === 409;
    throw new ErroDeEnvio(json.error ?? "Não conseguimos enviar agora.", repetir, res.status);
  }
  return json;
}

function mandar(url: string, metodo: "PUT" | "POST", corpo: FormData, progresso: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(metodo, url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progresso(Math.min(97, Math.round((e.loaded / e.total) * 97)));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.responseText) : reject(new ErroDeEnvio("Não conseguimos enviar agora.", true));
    xhr.onerror = () => reject(new ErroDeEnvio(SEM_REDE, true));
    xhr.ontimeout = xhr.onerror;
    xhr.timeout = 10 * 60_000;
    xhr.send(corpo);
  });
}

type Escolhido = {
  item: string;
  file: File;
  /** Quando foi escolhido (relógio do servidor): mantém a ordem das páginas. */
  escolhidoEm: number;
  /** Endereço já criado para este arquivo: "Tentar de novo" continua dele. */
  caminho?: string;
};

async function enviar(token: string, a: Escolhido, progresso: (p: number) => void): Promise<Registrado> {
  const { item, file: original, escolhidoEm } = a;
  const base = `/api/portal/${token}/upload`;
  // O arquivo já chegou: só falta registrar. Repetir não duplica.
  const concluir = async (caminho: string): Promise<Registrado> => {
    const r = await chamar<{ documento: Registrado }>(`${base}/concluir`, { caminho, nome: original.name, escolhidoEm });
    return r.documento;
  };
  // Nova tentativa: talvez só a resposta tenha se perdido.
  if (a.caminho) {
    try {
      return await concluir(a.caminho);
    } catch (e) {
      if (!(e instanceof ErroDeEnvio) || e.status !== 409) throw e;
      a.caminho = undefined;
    }
  }

  const file = await prepararArquivo(original);
  const mime = mimeAceito(file.name, file.type);
  if (!mime) throw new ErroDeEnvio(FORMATO_NAO_ACEITO, false);
  if (file.size > TAMANHO_MAXIMO) throw new ErroDeEnvio(ARQUIVO_GRANDE, false);
  if (!file.size) throw new ErroDeEnvio("O arquivo está vazio.", false);

  const destino = await chamar<{ url: string; caminho: string; mime: string }>(`${base}/iniciar`, {
    tipo: item,
    nome: file.name,
    tamanho: file.size,
    mime: file.type,
  });
  a.caminho = destino.caminho;
  try {
    // Mesmo formato do cliente oficial do Supabase para endereço assinado.
    const corpo = new FormData();
    corpo.append("cacheControl", "3600");
    corpo.append("", new File([file], file.name, { type: destino.mime }));
    await mandar(destino.url, "PUT", corpo, progresso);
  } catch (e) {
    if (file.size > TAMANHO_MAXIMO_PELO_SERVIDOR) throw e;
    const corpo = new FormData();
    corpo.append("tipo", item);
    corpo.append("caminho", destino.caminho);
    corpo.append("escolhidoEm", String(escolhidoEm));
    corpo.append("file", file);
    const r = JSON.parse(await mandar(base, "POST", corpo, progresso)) as { documento: Registrado };
    return r.documento;
  }

  // Insiste antes de incomodar o cliente.
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await concluir(destino.caminho);
    } catch (e) {
      if (tentativa >= 3 || !(e instanceof ErroDeEnvio) || !e.repetir) throw e;
      await esperar(tentativa * 1500);
    }
  }
}

/** `horaServidor`: a hora do servidor quando a página abriu (o relógio do aparelho pode estar errado). */
export function useEnvios(token: string, horaServidor: number, aoEsvaziar: () => void) {
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [acerto] = useState(() => horaServidor - Date.now());
  const ultimaEscolha = useRef(0);
  const arquivos = useRef(new Map<string, Escolhido>());
  const fila = useRef<string[]>([]);
  const emVoo = useRef(0);

  const mudar = useCallback((id: string, m: Partial<Envio>) => {
    setEnvios((l) => l.map((e) => (e.id === id ? { ...e, ...m } : e)));
  }, []);

  const trabalhar = useCallback(async () => {
    if (emVoo.current >= AO_MESMO_TEMPO) return;
    emVoo.current++;
    for (let id = fila.current.shift(); id; id = fila.current.shift()) {
      const a = arquivos.current.get(id);
      if (!a) continue;
      const atual = id;
      try {
        const doc = await enviar(token, a, (progresso) => mudar(atual, { progresso }));
        arquivos.current.delete(atual);
        mudar(atual, { estado: "pronto", progresso: 100, doc });
      } catch (e) {
        const erro = e instanceof ErroDeEnvio ? e : new ErroDeEnvio("Não conseguimos enviar agora.", true);
        mudar(atual, { estado: "erro", erro: erro.message, repetir: erro.repetir });
      }
    }
    emVoo.current--;
    if (emVoo.current === 0) aoEsvaziar();
  }, [aoEsvaziar, mudar, token]);

  const adicionar = useCallback(
    (item: string, files: File[]) => {
      const novos = files.map((file): Envio => {
        const id = crypto.randomUUID();
        // Um milissegundo de diferença entre os da mesma escolha: a ordem fica.
        ultimaEscolha.current = Math.max(ultimaEscolha.current + 1, Date.now() + acerto);
        arquivos.current.set(id, { item, file, escolhidoEm: ultimaEscolha.current });
        fila.current.push(id);
        return {
          id,
          item,
          nome: file.name,
          tamanho: file.size,
          progresso: 0,
          estado: "enviando",
          previa: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
        };
      });
      setEnvios((l) => [...l, ...novos]);
      for (let i = 0; i < Math.min(AO_MESMO_TEMPO, novos.length); i++) void trabalhar();
    },
    [acerto, trabalhar],
  );

  const repetir = useCallback(
    (id: string) => {
      if (!arquivos.current.has(id)) return;
      mudar(id, { estado: "enviando", progresso: 0, erro: undefined });
      fila.current.push(id);
      void trabalhar();
    },
    [mudar, trabalhar],
  );

  const descartar = useCallback((id: string) => {
    arquivos.current.delete(id);
    setEnvios((l) => {
      const e = l.find((x) => x.id === id);
      if (e?.previa) URL.revokeObjectURL(e.previa);
      return l.filter((x) => x.id !== id);
    });
  }, []);

  return { envios, adicionar, repetir, descartar };
}
