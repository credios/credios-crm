"use client";

import { useRef, useState } from "react";

import type { ArquivoDaPagina } from "@/lib/portal/pagina";
import type { ItemPagina } from "@/lib/portal/checklist";

import { ContatoConjuge } from "./contato-conjuge";
import type { Envio } from "./envio";
import { BOTAO_TEXTO, FOCO } from "./estilos";
import { tamanhoLegivel } from "./textos";
import type { Portal } from "./use-portal";

export const ACEITOS = "image/*,application/pdf,.pdf,.heic,.heif";

type Props = {
  item: ItemPagina;
  arquivos: ArquivoDaPagina[];
  envios: Envio[];
  recebido: boolean;
  /** Fotos do imóvel: grade de miniaturas no lugar da lista. */
  comoFotos?: boolean;
  onEnviar: (files: File[]) => void;
  onRepetir: (id: string) => void;
  onDescartar: (id: string) => void;
  onRemover: (arquivo: ArquivoDaPagina) => Promise<boolean>;
  onDispensar: (valor: boolean) => Promise<boolean>;
};

/** Dos escolhidos, os que ainda cabem no item, e o recado quando sobra. */
export function oQueCabe(files: File[], max: number, total: number): { cabem: File[]; recado: string } {
  const cabem = files.slice(0, Math.max(0, max - total));
  if (cabem.length === files.length) return { cabem, recado: "" };
  const foram = cabem.length ? `Enviamos ${cabem.length === 1 ? "o primeiro" : `os ${cabem.length} primeiros`}.` : "";
  return { cabem, recado: `Cabem ${max} arquivos aqui. ${foram}` };
}

/** Um documento da lista: o que é, o que já chegou e o botão de enviar. */
export function PortalItem(p: Props) {
  const { item, arquivos, envios, recebido } = p;
  const input = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);
  const [recado, setRecado] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const emAndamento = envios.filter((e) => e.estado !== "pronto");
  const total = arquivos.length + emAndamento.length;
  const cheio = total >= item.maxArquivos;
  const idTitulo = `doc-${item.key}`;

  function escolher(lista: FileList | null) {
    const files = Array.from(lista ?? []);
    if (!files.length) return;
    const { cabem, recado: aviso } = oQueCabe(files, item.maxArquivos, total);
    setRecado(aviso);
    if (cabem.length) p.onEnviar(cabem);
  }

  async function dispensar(valor: boolean) {
    setOcupado(true);
    const ok = await p.onDispensar(valor);
    setRecado(ok ? "" : "Não conseguimos salvar agora. Tente de novo.");
    setOcupado(false);
  }

  return (
    <li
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
      className={`grid grid-cols-[1.75rem_1fr] gap-x-4 px-5 py-5 sm:px-7 sm:py-6 ${sobre ? "bg-blue-50" : ""}`}
    >
      <Marca recebido={recebido} atencao={!!item.aviso} dispensado={item.dispensado} />
      <div className="min-w-0">
        <div className="flex flex-col gap-x-6 gap-y-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h4 id={idTitulo} className="text-lg leading-snug font-semibold">
              {item.rotulo}
              {recebido && <span className="sr-only"> (recebido)</span>}
            </h4>
            {!item.dispensado && <p className="mt-1 leading-relaxed text-charcoal-500">{item.descricao}</p>}
            {item.dispensado && (
              <p className="mt-1 leading-relaxed text-charcoal-500">
                Tudo bem, seguimos sem a declaração.{" "}
                <button type="button" disabled={ocupado} className={BOTAO_TEXTO} onClick={() => void dispensar(false)}>
                  Desfazer
                </button>
              </p>
            )}
          </div>
          {!item.dispensado && !cheio && (
            <button
              type="button"
              aria-describedby={idTitulo}
              onClick={() => input.current?.click()}
              className={`inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-xl border-2 px-5 font-semibold ${FOCO} ${
                recebido || arquivos.length
                  ? "border-charcoal-200 bg-white text-blue-700 hover:border-blue-700"
                  : "border-blue-700 bg-white text-blue-700 hover:bg-blue-700 hover:text-white"
              }`}
            >
              <Seta />
              {recebido || arquivos.length ? "Mandar mais" : p.comoFotos ? "Escolher fotos" : "Enviar"}
            </button>
          )}
        </div>

        {recebido && !total && (
          <p className="mt-2 leading-relaxed text-charcoal-500">Já recebemos este documento.</p>
        )}
        {item.aviso && (
          <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 leading-relaxed text-amber-950">
            {item.aviso}
          </p>
        )}

        {p.comoFotos ? (
          <Fotos {...p} emAndamento={emAndamento} />
        ) : (
          total > 0 && (
            <ul className="mt-4 divide-y divide-ivory-subtle rounded-xl border border-ivory-subtle" aria-label={`Arquivos de ${item.rotulo}`}>
              {arquivos.map((a) => (
                <Guardado key={a.id} arquivo={a} onRemover={p.onRemover} />
              ))}
              {emAndamento.map((e) => (
                <EmEnvio key={e.id} envio={e} onRepetir={p.onRepetir} onDescartar={p.onDescartar} />
              ))}
            </ul>
          )
        )}

        {item.podeDispensar && !item.dispensado && total === 0 && (
          <p className="mt-4">
            <button type="button" disabled={ocupado} className={BOTAO_TEXTO} onClick={() => void dispensar(true)}>
              {item.key === "irpf" ? "Não declaro Imposto de Renda" : "Meu cônjuge não declara Imposto de Renda"}
            </button>
          </p>
        )}
        <p role="status" className={recado ? "mt-3 text-charcoal-500" : "sr-only"}>
          {recado}
        </p>
        <input
          ref={input}
          type="file"
          accept={ACEITOS}
          multiple
          tabIndex={-1}
          className="sr-only"
          aria-label={`Escolher arquivo: ${item.rotulo}`}
          onChange={(e) => {
            escolher(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
    </li>
  );
}

/** O item que se escreve em vez de enviar: telefone e e-mail do cônjuge. */
export function PortalContato({ item, onSalvar }: { item: ItemPagina; onSalvar: Portal["salvarContato"] }) {
  return (
    <li className="grid grid-cols-[1.75rem_1fr] gap-x-4 px-5 py-5 sm:px-7 sm:py-6">
      <Marca recebido={item.ok} atencao={false} dispensado={false} />
      <div className="min-w-0">
        <h4 className="text-lg leading-snug font-semibold">
          {item.rotulo}
          {item.ok && <span className="sr-only"> (recebido)</span>}
        </h4>
        {!item.ok && <p className="mt-1 leading-relaxed text-charcoal-500">{item.descricao}</p>}
        <div className={item.ok ? "mt-1" : "mt-4"}>
          <ContatoConjuge
            item={item}
            onSalvar={onSalvar}
            botao={`inline-flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 border-blue-700 bg-white px-7 font-semibold text-blue-700 hover:bg-blue-700 hover:text-white ${FOCO}`}
          />
        </div>
      </div>
    </li>
  );
}

function Marca({ recebido, atencao, dispensado }: { recebido: boolean; atencao: boolean; dispensado: boolean }) {
  if (recebido || dispensado) {
    return (
      <svg viewBox="0 0 28 28" className="mt-0.5 size-7" aria-hidden>
        <circle cx="14" cy="14" r="14" className="fill-emerald-800" />
        <path d="m8 14.5 4 4 8-8.5" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" className="mt-0.5 size-7" fill="none" aria-hidden>
      <circle cx="14" cy="14" r="12.75" strokeWidth="2.5" className={atencao ? "stroke-amber-700" : "stroke-charcoal-200"} />
      {atencao && <path d="M14 8v7.5M14 19.6v.1" strokeWidth="2.8" strokeLinecap="round" className="stroke-amber-800" />}
    </svg>
  );
}

function Seta() {
  return (
    <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M10 13V3.5M6 7.2 10 3.2l4 4M3.5 13v2.2a1.8 1.8 0 0 0 1.8 1.8h9.4a1.8 1.8 0 0 0 1.8-1.8V13" />
    </svg>
  );
}

/** Arquivo já guardado. Remover pede um segundo toque. */
function Guardado({ arquivo, onRemover }: { arquivo: ArquivoDaPagina; onRemover: Props["onRemover"] }) {
  const [passo, setPasso] = useState<"nada" | "confirmar" | "removendo" | "erro">("nada");
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
      <span className="min-w-0 flex-1 basis-40 truncate font-medium">{arquivo.nome}</span>
      {arquivo.tamanho > 0 && passo === "nada" && (
        <span className="text-sm text-charcoal-500 tabular-nums">{tamanhoLegivel(arquivo.tamanho)}</span>
      )}
      {arquivo.removivel && (
        <Remover
          passo={passo}
          nome={arquivo.nome}
          onPasso={setPasso}
          onConfirmar={async () => {
            setPasso("removendo");
            if (!(await onRemover(arquivo))) setPasso("erro");
          }}
        />
      )}
    </li>
  );
}

export function Remover({
  passo,
  nome,
  onPasso,
  onConfirmar,
}: {
  passo: "nada" | "confirmar" | "removendo" | "erro";
  nome: string;
  onPasso: (p: "nada" | "confirmar") => void;
  onConfirmar: () => Promise<void>;
}) {
  if (passo === "removendo") return <span className="flex min-h-11 items-center text-charcoal-500">Removendo…</span>;
  if (passo === "nada") {
    return (
      <button
        type="button"
        aria-label={`Remover ${nome}`}
        onClick={() => onPasso("confirmar")}
        className={`-mr-2 min-h-11 cursor-pointer rounded-lg px-2 font-medium text-charcoal-500 hover:text-blue-950 hover:underline ${FOCO}`}
      >
        Remover
      </button>
    );
  }
  return (
    <span className="flex items-center gap-4">
      <button
        type="button"
        autoFocus
        onClick={() => void onConfirmar()}
        className={`min-h-11 cursor-pointer rounded-lg px-1 font-semibold text-red-900 underline underline-offset-4 ${FOCO}`}
      >
        {passo === "erro" ? "Não deu certo. Tentar de novo" : "Remover mesmo"}
      </button>
      <button type="button" onClick={() => onPasso("nada")} className={`min-h-11 cursor-pointer rounded-lg px-1 font-medium text-charcoal-500 ${FOCO}`}>
        Manter
      </button>
    </span>
  );
}

function EmEnvio({ envio, onRepetir, onDescartar }: { envio: Envio } & Pick<Props, "onRepetir" | "onDescartar">) {
  const erro = envio.estado === "erro";
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-4">
        <span className="min-w-0 flex-1 truncate font-medium">{envio.nome}</span>
        {!erro && <span className="text-sm text-charcoal-500 tabular-nums">{envio.progresso}%</span>}
      </div>
      {erro ? (
        <div role="alert" className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="text-red-900">{envio.erro}</span>
          {envio.repetir && (
            <button type="button" className={BOTAO_TEXTO} onClick={() => onRepetir(envio.id)}>
              Tentar de novo
            </button>
          )}
          <button type="button" className={BOTAO_TEXTO} onClick={() => onDescartar(envio.id)}>
            Tirar da lista
          </button>
        </div>
      ) : (
        <Barra valor={envio.progresso} rotulo={`Enviando ${envio.nome}`} />
      )}
    </li>
  );
}

export function Barra({ valor, rotulo }: { valor: number; rotulo: string }) {
  return (
    <div role="progressbar" aria-label={rotulo} aria-valuenow={valor} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 overflow-hidden rounded-full bg-ivory-subtle">
      <div className="h-full rounded-full bg-blue-700 motion-safe:transition-[width] motion-safe:duration-300" style={{ width: `${Math.max(3, valor)}%` }} />
    </div>
  );
}

/** Grade das fotos do imóvel. Fotos de outra visita aparecem pelo nome. */
export function Fotos({
  arquivos,
  envios,
  emAndamento,
  onRemover,
  onRepetir,
  onDescartar,
  item,
}: Pick<Props, "arquivos" | "envios" | "onRemover" | "onRepetir" | "onDescartar" | "item"> & { emAndamento: Envio[] }) {
  if (!arquivos.length && !emAndamento.length) return null;
  const previa = new Map(envios.filter((e) => e.doc && e.previa).map((e) => [e.doc!.id, e.previa!]));
  return (
    <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label={`${item.rotulo} enviadas`}>
      {arquivos.map((a) => (
        <Foto key={a.id} nome={a.nome} previa={previa.get(a.id)} arquivo={a} onRemover={onRemover} />
      ))}
      {emAndamento.map((e) => (
        <li key={e.id} className="overflow-hidden rounded-xl border border-ivory-subtle">
          <Quadro previa={e.previa} nome={e.nome} apagada />
          <div className="px-3 py-2">
            {e.estado === "erro" ? (
              <div role="alert" className="text-red-900">
                {e.erro}{" "}
                {e.repetir && (
                  <button type="button" className={BOTAO_TEXTO} onClick={() => onRepetir(e.id)}>
                    Tentar de novo
                  </button>
                )}{" "}
                <button type="button" className={BOTAO_TEXTO} onClick={() => onDescartar(e.id)}>
                  Tirar
                </button>
              </div>
            ) : (
              <Barra valor={e.progresso} rotulo={`Enviando ${e.nome}`} />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Foto({ nome, previa, arquivo, onRemover }: { nome: string; previa?: string; arquivo: ArquivoDaPagina; onRemover: Props["onRemover"] }) {
  const [passo, setPasso] = useState<"nada" | "confirmar" | "removendo" | "erro">("nada");
  return (
    <li className="overflow-hidden rounded-xl border border-ivory-subtle">
      <Quadro previa={previa} nome={nome} />
      {arquivo.removivel && (
        <div className="px-3">
          <Remover
            passo={passo}
            nome={nome}
            onPasso={setPasso}
            onConfirmar={async () => {
              setPasso("removendo");
              if (!(await onRemover(arquivo))) setPasso("erro");
            }}
          />
        </div>
      )}
    </li>
  );
}

function Quadro({ previa, nome, apagada }: { previa?: string; nome: string; apagada?: boolean }) {
  return previa ? (
    // Miniatura local (object URL): não passa pelo otimizador do Next.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={previa} alt={nome} className={`aspect-4/3 w-full object-cover ${apagada ? "opacity-60" : ""}`} />
  ) : (
    <div className="flex aspect-4/3 items-center justify-center bg-ivory-muted px-3 text-center text-sm font-medium break-all text-charcoal-500">
      <span className="line-clamp-3">{nome}</span>
    </div>
  );
}
