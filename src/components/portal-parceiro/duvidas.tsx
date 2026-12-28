"use client";

import { ChevronDown, Link2, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Input } from "@/components/ui/input";
import type { Duvida, GrupoDuvidas } from "@/lib/portal-parceiro/duvidas";

/** Sem acento e em minúsculas: "sindico" acha "síndico". */
const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const textoDe = (d: Duvida) =>
  normalizar([d.pergunta, ...d.resposta, ...(d.lista?.itens ?? []), d.lista?.depois ?? ""].join(" "));

export function DuvidasBusca({ grupos }: { grupos: GrupoDuvidas[] }) {
  const [busca, setBusca] = useState("");
  const [copiado, setCopiado] = useState<string | null>(null);

  // Endereço com #pergunta: abre a resposta e leva até ela.
  useEffect(() => {
    const abrir = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      if (!(el instanceof HTMLDetailsElement)) return;
      el.open = true;
      el.scrollIntoView({ block: "start" });
    };
    abrir();
    window.addEventListener("hashchange", abrir);
    return () => window.removeEventListener("hashchange", abrir);
  }, []);

  const palavras = normalizar(busca).split(/\s+/).filter(Boolean);
  const indice = useMemo(
    () => new Map(grupos.flatMap((g) => g.duvidas.map((d) => [d.id, textoDe(d)] as const))),
    [grupos],
  );
  const visiveis = grupos
    .map((g) => ({
      ...g,
      duvidas: g.duvidas.filter((d) => palavras.every((p) => indice.get(d.id)!.includes(p))),
    }))
    .filter((g) => g.duvidas.length > 0);
  const total = visiveis.reduce((n, g) => n + g.duvidas.length, 0);

  async function copiar(id: string) {
    const url = `${window.location.origin}${window.location.pathname}#${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(id);
      setTimeout(() => setCopiado((c) => (c === id ? null : c)), 2500);
    } catch {
      // Sem permissão para copiar: o endereço da página passa a ser o da pergunta.
      window.location.assign(`#${id}`);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar uma dúvida"
            aria-label="Buscar uma dúvida"
            className="h-11 pl-9"
          />
        </div>
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {palavras.length === 0
            ? ""
            : total === 0
              ? "Não encontramos essa dúvida. Tente outra palavra ou fale com a gente."
              : total === 1
                ? "1 resposta encontrada."
                : `${total} respostas encontradas.`}
        </p>
      </div>

      {visiveis.map((g) => (
        <section key={g.id} aria-labelledby={`grupo-${g.id}`} className="space-y-2">
          <h2 id={`grupo-${g.id}`} className="text-base font-semibold">
            {g.titulo}
          </h2>
          <div className="divide-y rounded-xl border bg-card">
            {g.duvidas.map((d) => (
              <details key={d.id} id={d.id} className="group scroll-mt-28">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-medium hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
                  {d.pergunta}
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <div className="max-w-3xl space-y-2 px-4 pb-4 text-sm leading-relaxed text-muted-foreground">
                  {d.resposta.map((p) => (
                    <p key={p}>{p}</p>
                  ))}
                  {d.lista && (
                    <>
                      <ul className="list-disc space-y-1 pl-5">
                        {d.lista.itens.map((i) => (
                          <li key={i}>{i}</li>
                        ))}
                      </ul>
                      {d.lista.depois && <p>{d.lista.depois}</p>}
                    </>
                  )}
                  <div className="flex flex-wrap items-center gap-x-5">
                    {d.link && (
                      <Link
                        href={d.link.href}
                        prefetch={false}
                        className="inline-flex min-h-11 items-center font-medium text-primary hover:underline sm:min-h-8"
                      >
                        {d.link.texto}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => copiar(d.id)}
                      aria-label={`Copiar o link desta resposta: ${d.pergunta}`}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-xs hover:text-foreground hover:underline sm:min-h-8"
                    >
                      <Link2 className="size-3.5" aria-hidden />
                      <span aria-live="polite">{copiado === d.id ? "Link copiado" : "Copiar link"}</span>
                    </button>
                  </div>
                </div>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
