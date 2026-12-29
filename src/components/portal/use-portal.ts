"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { CHAVE_OUTROS } from "@/lib/documentos/lista";
import type { ItemPagina } from "@/lib/portal/checklist";
import type { ArquivoDaPagina, DadosDaPagina } from "@/lib/portal/pagina";

import { useEnvios } from "./envio";

/** Depois do último envio, quando buscar o resultado da conferência. */
const CONFERIR_DEPOIS_MS = [45_000, 120_000];
/** Enquanto a leitura separa o que veio de uma vez: de quanto em quanto tempo, e até quando. */
const SEPARANDO_A_CADA_MS = 8_000;
const SEPARANDO_CONSULTAS = 40;

/**
 * O que a página do cliente faz, sem nada de aparência: envios, arquivos
 * guardados, remover, "não declaro" e "terminei". `atualizarJa`: busca a
 * situação nova assim que o envio termina, além das conferências de sempre.
 */
export function usePortal(token: string, dados: DadosDaPagina, atualizarJa = false) {
  const router = useRouter();
  const [removidos, setRemovidos] = useState<ReadonlySet<string>>(new Set());
  const [terminou, setTerminou] = useState(false);
  const relogios = useRef<number[]>([]);

  const limpar = useCallback(() => {
    relogios.current.forEach((t) => window.clearTimeout(t));
    relogios.current = [];
  }, []);
  // Acabou de enviar: a conferência roda no servidor; a página busca o
  // resultado sozinha (ex.: "não deu para ler esta foto").
  const aoEsvaziar = useCallback(() => {
    limpar();
    const quando = atualizarJa ? [0, ...CONFERIR_DEPOIS_MS] : CONFERIR_DEPOIS_MS;
    relogios.current = quando.map((ms) => window.setTimeout(() => router.refresh(), ms));
  }, [atualizarJa, limpar, router]);
  useEffect(() => limpar, [limpar]);

  const { envios, adicionar, repetir, descartar } = useEnvios(token, dados.agora, aoEsvaziar);
  const enviando = envios.filter((e) => e.estado === "enviando").length;
  const comErro = envios.filter((e) => e.estado === "erro").length;

  // Fechar a aba no meio de um envio perde o arquivo: o navegador avisa.
  useEffect(() => {
    if (!enviando) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [enviando]);

  // Guardados = os do servidor + os que acabaram de subir (até ele devolver).
  const { arquivos, recemChegados } = useMemo(() => {
    const vistos = new Set(dados.arquivos.map((a) => a.id));
    const novos = envios
      .flatMap((e): ArquivoDaPagina[] =>
        e.doc && !vistos.has(e.doc.id)
          ? [{ id: e.doc.id, item: e.item, nome: e.doc.nome, tamanho: e.doc.tamanho, removivel: true, separando: e.item === CHAVE_OUTROS }]
          : [],
      )
      .filter((a) => !removidos.has(a.id));
    return {
      arquivos: [...dados.arquivos.filter((a) => !removidos.has(a.id)), ...novos],
      recemChegados: new Set(novos.map((a) => a.item)),
    };
  }, [dados.arquivos, envios, removidos]);

  const separando = arquivos.filter((a) => a.separando).length;
  const consultas = useRef(0);
  useEffect(() => {
    if (!atualizarJa || !separando) consultas.current = 0;
    else if (!enviando && consultas.current < SEPARANDO_CONSULTAS) {
      const t = window.setTimeout(() => {
        consultas.current++;
        router.refresh();
      }, SEPARANDO_A_CADA_MS);
      return () => window.clearTimeout(t);
    }
    // `dados` muda a cada consulta: é o que marca a próxima.
  }, [atualizarJa, dados, enviando, router, separando]);

  const doItem = (key: string) => arquivos.filter((a) => a.item === key);
  // Vale a conferência do servidor (`ok`); arquivo recém-chegado conta até ela rodar.
  const chegou = (i: ItemPagina) => i.dispensado || i.ok || (doItem(i.key).length > 0 && !i.aviso);

  async function remover(a: ArquivoDaPagina): Promise<boolean> {
    const ok = await fetch(`/api/portal/${token}/upload?docId=${a.id}`, { method: "DELETE" })
      .then((r) => r.ok || r.status === 404)
      .catch(() => false);
    if (ok) {
      setRemovidos((s) => new Set(s).add(a.id));
      router.refresh();
    }
    return ok;
  }

  async function dispensar(key: string, valor: boolean): Promise<boolean> {
    const ok = await fetch(`/api/portal/${token}/perfil`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ naoDeclaraIr: key, valor }),
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) router.refresh();
    return ok;
  }

  /** Telefone e e-mail do cônjuge; campo vazio fica como está. */
  async function salvarContato(contato: { telefone: string; email: string }): Promise<boolean> {
    const ok = await fetch(`/api/portal/${token}/perfil`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ contatoConjuge: contato }),
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) router.refresh();
    return ok;
  }

  function terminar() {
    setTerminou(true);
    void fetch(`/api/portal/${token}/pronto`, { method: "POST" }).catch(() => {});
  }

  return {
    envios,
    adicionar,
    repetir,
    descartar,
    enviando,
    comErro,
    /** Arquivos mandados de uma vez que a leitura ainda não pôs no lugar. */
    separando,
    arquivos,
    /** Itens com arquivo que o servidor ainda não devolveu. */
    recemChegados,
    doItem,
    chegou,
    remover,
    dispensar,
    salvarContato,
    terminou,
    terminar,
  };
}

export type Portal = ReturnType<typeof usePortal>;
