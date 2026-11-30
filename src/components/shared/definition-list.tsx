"use client";

import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export type CampoDef = {
  /** Rótulo do campo ("WhatsApp"). */
  label: string;
  /** Valor já formatado. Vazio (null, undefined, "" ou "—") = campo vazio. */
  valor: ReactNode;
  /** Texto a copiar; mostra o botão de copiar no hover/foco da linha. */
  copiar?: string;
  /** Link do valor (telefone, e-mail, WhatsApp). */
  href?: string;
  /** Número ou R$: algarismos alinhados e valor em 500. */
  numerico?: boolean;
};

function vazio(valor: ReactNode): boolean {
  return valor == null || valor === "" || valor === "—" || valor === false;
}

function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copiar ${rotulo}`}
      onClick={() => {
        void navigator.clipboard?.writeText(texto).then(() => {
          setCopiado(true);
          setTimeout(() => setCopiado(false), 1500);
        });
      }}
      className="ml-1.5 inline-flex size-5 items-center justify-center rounded-sm text-fg-tertiary opacity-0 transition-opacity hover:bg-hover hover:text-fg-primary focus-visible:opacity-100 group-hover/campo:opacity-100 pointer-coarse:opacity-100"
    >
      {copiado ? <Check className="size-3" /> : <Copy className="size-3" />}
    </button>
  );
}

/**
 * Lista de rótulo e valor da ficha (plano de design, 5.11). Campo vazio NÃO
 * aparece: no fim fica "+ CPF, estado civil" (até 3 nomes), que expande os
 * vazios com "Não informado". `mostrarVazios` força a lista completa (modo de
 * edição, ou quando faltar dado for o ponto da tela).
 */
export function DefinitionList({
  campos,
  mostrarVazios,
  vazioTexto = "Nenhum dado.",
  className,
}: {
  campos: CampoDef[];
  mostrarVazios?: boolean;
  /** Texto quando a seção inteira está vazia. */
  vazioTexto?: string;
  className?: string;
}) {
  const [expandido, setExpandido] = useState(false);
  const preenchidos = campos.filter((c) => !vazio(c.valor));
  const vazios = campos.filter((c) => vazio(c.valor));
  const mostrarTodos = mostrarVazios || expandido;
  const visiveis = mostrarTodos ? campos : preenchidos;

  const resumoVazios = vazios
    .slice(0, 3)
    .map((c) => c.label)
    .join(", ");
  const extra = vazios.length > 3 ? ` e mais ${vazios.length - 3}` : "";

  return (
    <div className={className}>
      {preenchidos.length === 0 && !mostrarTodos ? (
        <p className="py-1 text-sm text-fg-secondary">{vazioTexto}</p>
      ) : (
        <dl className="grid grid-cols-[132px_1fr] gap-x-3">
          {visiveis.map((c) => {
            const semValor = vazio(c.valor);
            return (
              <div key={c.label} className="group/campo contents">
                <dt className="min-h-7 py-1 text-xs text-fg-secondary">{c.label}</dt>
                <dd
                  className={cn(
                    "min-h-7 min-w-0 py-1 text-sm break-words",
                    semValor ? "text-fg-faint-2" : "text-fg-primary",
                    c.numerico && !semValor && "font-medium tabular-nums"
                  )}
                >
                  {semValor ? (
                    "Não informado"
                  ) : c.href ? (
                    <a
                      href={c.href}
                      className="text-text-link hover:underline"
                      {...(c.href.startsWith("http")
                        ? { target: "_blank", rel: "noopener noreferrer" }
                        : {})}
                    >
                      {c.valor}
                    </a>
                  ) : (
                    c.valor
                  )}
                  {!semValor && c.copiar && <BotaoCopiar texto={c.copiar} rotulo={c.label} />}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {!mostrarVazios && vazios.length > 0 && (
        <button
          type="button"
          onClick={() => setExpandido((e) => !e)}
          className="mt-1 text-xs text-text-link hover:underline"
        >
          {expandido ? "Esconder campos vazios" : `+ ${resumoVazios}${extra}`}
        </button>
      )}
    </div>
  );
}
