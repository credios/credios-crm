"use client";

import { useRef, useState } from "react";

import type { BlocoPagina, ItemPagina } from "@/lib/portal/checklist";

import type { Portal } from "../use-portal";
import { FOCO } from "../estilos";
import { Documento, situacaoDoItem } from "./documento";

/** Lista maior que isto mostra só os próximos, com o resto a um toque. */
const LISTA_CURTA = 8;
const PENDENTES_A_VISTA = 4;

const PAINEL = "-mx-5 divide-y divide-ivory-subtle border-y border-ivory-subtle bg-white sm:mx-0 sm:overflow-hidden sm:rounded-2xl sm:border";

/** Traz o documento para a vista e põe o foco no título dele. */
export function irPara(el: HTMLElement | null | undefined) {
  if (!el) return;
  const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "start", behavior: calmo ? "auto" : "smooth" });
  el.querySelector("button")?.focus({ preventScroll: true });
}

/**
 * Os documentos do pedido, um aberto por vez. Abre sozinho no que precisa de
 * atenção ou, se não houver, no próximo da fila.
 */
export function ListaDoPedido({
  itens,
  portal,
  comHeloisa,
  fila,
  registrar,
}: {
  itens: ItemPagina[];
  portal: Portal;
  comHeloisa: boolean;
  fila: Fila;
  registrar: (key: string, el: HTMLElement | null) => void;
}) {
  const [todos, setTodos] = useState(false);
  const pendentes = itens.filter((i) => situacaoDoItem(i, portal).tom === "falta" && i.key !== fila.aberto);
  const guardados = todos || itens.length <= LISTA_CURTA ? [] : pendentes.slice(PENDENTES_A_VISTA);
  return (
    <ul className={PAINEL}>
      {itens.map((item) => {
        if (guardados.includes(item)) return null;
        const proximo = fila.depoisDe(item.key);
        return (
          <Documento
            key={item.key}
            linha={(el) => registrar(item.key, el)}
            item={item}
            portal={portal}
            comHeloisa={comHeloisa}
            aberto={fila.aberto === item.key}
            adiado={fila.adiados.has(item.key)}
            onAlternar={() => fila.abrir(fila.aberto === item.key ? null : item.key)}
            onMexeu={() => fila.abrir(item.key)}
            proximo={proximo?.rotulo}
            onProximo={() => proximo && fila.seguir(proximo.key)}
            onDepois={() => fila.adiar(item.key)}
          />
        );
      })}
      {guardados.length > 0 && (
        <li>
          <button
            type="button"
            onClick={() => setTodos(true)}
            className={`min-h-16 w-full cursor-pointer px-5 py-3.5 text-left text-lg font-semibold text-blue-700 hover:bg-ivory-base/70 sm:px-7 ${FOCO} focus-visible:-outline-offset-3`}
          >
            {guardados.length === 1 ? "Ver mais 1 documento" : `Ver mais ${guardados.length} documentos`}
          </button>
        </li>
      )}
    </ul>
  );
}

export type Fila = ReturnType<typeof useFila>;

/** Qual documento está aberto e qual vem depois. */
export function useFila(itens: ItemPagina[], portal: Portal) {
  // undefined = a página escolhe; null = a pessoa fechou todos.
  const [escolhido, setEscolhido] = useState<string | null | undefined>(undefined);
  const [adiados, setAdiados] = useState<ReadonlySet<string>>(new Set());
  const linhas = useRef(new Map<string, HTMLElement>());

  const pronto = (i: ItemPagina) => portal.recemChegados.has(i.key) || portal.chegou(i);
  const faltando = itens.filter((i) => !pronto(i));
  const naFila = [...faltando.filter((i) => i.aviso), ...faltando.filter((i) => !i.aviso && !adiados.has(i.key))];
  const existe = escolhido == null || itens.some((i) => i.key === escolhido);
  const aberto = escolhido === undefined || !existe ? (naFila[0]?.key ?? null) : escolhido;

  const seguir = (key: string) => {
    setEscolhido(key);
    // Espera a lista se rearrumar (o de cima fecha) antes de rolar.
    window.setTimeout(() => irPara(linhas.current.get(key)), 30);
  };

  return {
    aberto,
    adiados,
    proximo: naFila[0] ?? null,
    abrir: (key: string | null) => setEscolhido(key),
    /** A página volta a escolher (depois de "mandar tudo", o que faltou). */
    automatico: () => setEscolhido(undefined),
    seguir,
    depoisDe: (key: string) => naFila.find((i) => i.key !== key) ?? null,
    adiar: (key: string) => {
      setAdiados((s) => new Set(s).add(key));
      const outro = naFila.find((i) => i.key !== key);
      if (outro) seguir(outro.key);
      else setEscolhido(null);
    },
    registrar: (key: string, el: HTMLElement | null) => {
      if (el) linhas.current.set(key, el);
      else linhas.current.delete(key);
    },
  };
}

/** Os que podem vir depois, os que ajudam, as fotos e os avulsos: um painel só. */
export function ListaDoResto({ blocos, portal, comHeloisa }: { blocos: BlocoPagina[]; portal: Portal; comHeloisa: boolean }) {
  const [aberto, setAberto] = useState<string | null>(null);
  return (
    <div className="space-y-8">
      {blocos.map((b) => (
        <section key={b.id} aria-labelledby={`resto-${b.id}`}>
          <h3 id={`resto-${b.id}`} className="text-lg font-bold">
            {b.titulo}
          </h3>
          <p className="mt-1 max-w-2xl leading-relaxed text-charcoal-500">{b.descricao}</p>
          <ul className={`${PAINEL} mt-3`}>
            {b.grupos
              .flatMap((g) => g.itens)
              .map((item) => (
                <Documento
                  key={item.key}
                  item={item}
                  portal={portal}
                  comHeloisa={comHeloisa}
                  comoFotos={b.id === "fotos"}
                  aberto={aberto === item.key}
                  onAlternar={() => setAberto(aberto === item.key ? null : item.key)}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
