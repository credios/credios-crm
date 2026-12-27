"use client";

import { useRef, useState } from "react";

import { CHAVE_OUTROS, MAX_ARQUIVOS_DE_UMA_VEZ } from "@/lib/documentos/lista";
import type { ArquivoDaPagina } from "@/lib/portal/pagina";

import { ACEITOS, Barra, oQueCabe } from "../portal-item";
import type { Portal } from "../use-portal";
import { BOTAO_CHEIO, BOTAO_LINHA, Guardado, Subindo } from "./documento";
import { Pasta } from "./icones";

const POR_QUE: Record<NonNullable<ArquivoDaPagina["semLugar"]>, string> = {
  senha: "Tem senha. Mande uma cópia sem a senha, ou uma foto de cada página.",
  ilegivel: "Não deu para ler. Mande de novo, com boa luz e a folha inteira.",
  nao_reconhecido: "Não achamos o documento dele na lista. Ficou guardado para o consultor ver.",
};

const arquivos = (n: number) => (n === 1 ? "1 arquivo" : `${n} arquivos`);

/**
 * Para quem já separou tudo: escolhe os arquivos juntos, e a leitura põe cada
 * um no documento certo. Eles sobem como "outros" até ela responder.
 */
export function MandarTudo({ portal, onEscolheu }: { portal: Portal; onEscolheu: () => void }) {
  const campo = useRef<HTMLInputElement>(null);
  const [recado, setRecado] = useState("");
  const [sobre, setSobre] = useState(false);

  const doLote = portal.envios.filter((e) => e.item === CHAVE_OUTROS);
  const subindo = doLote.filter((e) => e.estado === "enviando");
  const erros = doLote.filter((e) => e.estado === "erro");
  const repetiveis = erros.filter((e) => e.repetir);
  const naoSeparados = portal.arquivos.filter((a) => a.item === CHAVE_OUTROS && a.semLugar);
  const separados = doLote.filter((e) => portal.arquivos.some((a) => a.id === e.doc?.id && a.item !== CHAVE_OUTROS)).length;
  const { separando } = portal;
  const parado = !subindo.length && !separando;

  function escolher(lista: FileList | null) {
    const files = Array.from(lista ?? []);
    if (!files.length) return;
    const guardados = portal.doItem(CHAVE_OUTROS).length + subindo.length + erros.length;
    const { cabem, recado: sobra } = oQueCabe(files, MAX_ARQUIVOS_DE_UMA_VEZ, guardados);
    setRecado(sobra);
    if (!cabem.length) return;
    portal.adicionar(CHAVE_OUTROS, cabem);
    onEscolheu();
  }

  const enviados = doLote.length - subindo.length - erros.length;
  const media = doLote.length ? doLote.reduce((n, e) => n + (e.estado === "enviando" ? e.progresso : 100), 0) / doLote.length : 0;

  return (
    <section
      aria-labelledby="tudo-titulo"
      onDragOver={(e) => {
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSobre(false);
        escolher(e.dataTransfer.files);
      }}
      className={`-mx-5 border-y border-ivory-subtle bg-white px-5 py-6 sm:mx-0 sm:rounded-2xl sm:border sm:px-7 ${sobre ? "outline-3 outline-offset-4 outline-blue-300 outline-dashed" : ""}`}
    >
      <h3 id="tudo-titulo" className="text-xl leading-snug font-bold tracking-tight text-balance">
        {subindo.length
          ? "Recebendo os seus arquivos"
          : separando
            ? "Separando os seus arquivos"
            : separados
              ? "Arquivos no lugar certo"
              : "Já separou tudo? Mande de uma vez"}
      </h3>
      <p role="status" className="mt-1.5 max-w-xl leading-relaxed text-pretty text-charcoal-500">
        {subindo.length
          ? `${enviados} de ${arquivos(doLote.length)}. Espere terminar antes de fechar a página.`
          : separando
            ? `Recebemos ${arquivos(separando)}, e cada um vai para o documento certo. Leva cerca de 1 minuto. Se quiser, já pode fechar a página.`
            : separados
              ? `${separados === 1 ? "1 arquivo foi" : `${separados} arquivos foram`} para o documento certo. Veja na lista abaixo se falta algum.`
              : "Escolha os arquivos juntos, em qualquer ordem, e nós colocamos cada um no lugar certo. Só não junte documentos diferentes em um PDF só."}
      </p>
      {subindo.length > 0 && <Barra valor={Math.round(media)} rotulo="Enviando os arquivos" />}

      {(erros.length > 0 || (parado && naoSeparados.length > 0)) && (
        <ul className="mt-4 divide-y divide-ivory-subtle border-y border-ivory-subtle" aria-label="Arquivos que precisam de atenção">
          {erros.map((e) => (
            <Subindo key={e.id} envio={e} onDescartar={portal.descartar} />
          ))}
          {parado &&
            naoSeparados.map((a) => (
              <Guardado key={a.id} arquivo={a} nota={POR_QUE[a.semLugar!]} onRemover={portal.remover} />
            ))}
        </ul>
      )}

      {recado && (
        <p role="status" className="mt-3 text-charcoal-500">
          {recado}
        </p>
      )}

      {!subindo.length && (
        <div className="mt-4 flex flex-col gap-x-4 gap-y-3 sm:flex-row sm:flex-wrap sm:items-center">
          {repetiveis.length > 0 && (
            <button type="button" onClick={() => repetiveis.forEach((e) => portal.repetir(e.id))} className={BOTAO_CHEIO}>
              {repetiveis.length === 1 ? "Tentar de novo" : `Tentar de novo os ${repetiveis.length} arquivos`}
            </button>
          )}
          <button type="button" onClick={() => campo.current?.click()} className={BOTAO_LINHA}>
            <Pasta /> {doLote.length || separando ? "Mandar mais arquivos" : "Escolher vários arquivos"}
          </button>
          {!doLote.length && !separando && <span className="text-charcoal-500 pointer-coarse:hidden">ou arraste todos para cá</span>}
        </div>
      )}

      <input
        ref={campo}
        type="file"
        accept={ACEITOS}
        multiple
        tabIndex={-1}
        className="sr-only"
        aria-label="Escolher vários arquivos de uma vez"
        onChange={(e) => {
          escolher(e.target.files);
          e.target.value = "";
        }}
      />
    </section>
  );
}
