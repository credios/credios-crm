"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { tempoRelativo } from "@/lib/leads/tempo-relativo";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import {
  PARCEIRO_SEGMENTO_LABEL,
  PARCEIRO_STATUS_LABEL,
  PARCEIRO_STATUS_PROSPECT,
  type ParceiroSegmento,
} from "@/lib/parceiros/constants";
import type { LinhaParceiro } from "@/lib/parceiros/lista-regras";
import { cn } from "@/lib/utils";

/**
 * Quadro dos PROSPECTS (plano de 04/12/2026, 5.1): da triagem ao contrato
 * enviado. Arrastar o cartão muda o estágio. Parceiros ativos e encerrados
 * ficam na lista — o quadro é para conduzir quem ainda não fechou.
 */
export function ParceirosQuadro({ linhas }: { linhas: LinhaParceiro[] }) {
  const router = useRouter();
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string>>({});

  const estagio = (l: LinhaParceiro) => local[l.id] ?? l.status;

  async function mover(id: string, status: string) {
    const l = linhas.find((x) => x.id === id);
    if (!l || estagio(l) === status) return;
    setLocal((m) => ({ ...m, [id]: status }));
    const res = await fetch(`/api/parceiros/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    }).catch(() => null);
    if (!res?.ok) {
      const json = (await res?.json().catch(() => ({}))) ?? {};
      toast.error(mensagemDeErro(json as { error?: string }, "mudar o estágio"));
      setLocal((m) => {
        const n = { ...m };
        delete n[id];
        return n;
      });
      return;
    }
    toast.success(`${l.nome}: ${PARCEIRO_STATUS_LABEL[status as keyof typeof PARCEIRO_STATUS_LABEL]}.`);
    router.refresh();
  }

  const prospects = linhas.filter((l) =>
    (PARCEIRO_STATUS_PROSPECT as readonly string[]).includes(estagio(l)),
  );

  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {PARCEIRO_STATUS_PROSPECT.map((s) => {
        const coluna = prospects.filter((l) => estagio(l) === s);
        return (
          <section
            key={s}
            aria-label={PARCEIRO_STATUS_LABEL[s]}
            onDragOver={(e) => {
              e.preventDefault();
              setSobre(s);
            }}
            onDragLeave={() => setSobre((x) => (x === s ? null : x))}
            onDrop={(e) => {
              e.preventDefault();
              setSobre(null);
              const id = e.dataTransfer.getData("text/plain") || arrastando;
              if (id) void mover(id, s);
            }}
            className={cn(
              "flex w-64 shrink-0 flex-col rounded-xl border border-line-subtle bg-sunken p-2",
              sobre === s && "ring-2 ring-primary/40",
            )}
          >
            <h3 className="mb-2 flex items-center justify-between px-1 text-sm font-medium">
              {s === "novo" ? "Triagem / novo" : PARCEIRO_STATUS_LABEL[s]}
              <span className="tabular-nums text-fg-tertiary">{coluna.length}</span>
            </h3>
            <ul className="flex min-h-24 flex-col gap-2">
              {coluna.map((l) => (
                <li
                  key={l.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", l.id);
                    setArrastando(l.id);
                  }}
                  onDragEnd={() => setArrastando(null)}
                  className={cn(
                    "cursor-grab rounded-lg border border-line bg-card p-2.5 text-sm shadow-xs active:cursor-grabbing",
                    arrastando === l.id && "opacity-50",
                  )}
                >
                  <Link
                    href={`/parceiros/${l.id}`}
                    prefetch={false}
                    className="font-medium text-fg-primary hover:underline"
                  >
                    {l.nome}
                  </Link>
                  <p className="text-xs text-fg-tertiary">
                    {[
                      l.segmento
                        ? (PARCEIRO_SEGMENTO_LABEL[l.segmento as ParceiroSegmento] ?? l.segmento)
                        : null,
                      l.consultorNome ?? "sem responsável",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="mt-1 text-xs text-fg-secondary">
                    {l.ultimoContato
                      ? `Contato ${tempoRelativo(l.ultimoContato)}`
                      : `Entrou ${tempoRelativo(l.createdAt)}`}
                  </p>
                  {l.alerta && <p className="mt-0.5 text-xs text-warning-fg">{l.alerta}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
