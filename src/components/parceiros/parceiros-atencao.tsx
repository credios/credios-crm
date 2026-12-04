import { AlertCircle } from "lucide-react";
import Link from "next/link";

import type { AlertaParceiro } from "@/lib/parceiros/alertas";

/**
 * "Precisa de você" (plano de 04/12/2026, 5.5): o que pede ação agora, do
 * mais urgente ao menos. Mostra os primeiros; o resto aparece na linha de
 * cada parceiro.
 */
export function ParceirosAtencao({ alertas, max = 6 }: { alertas: AlertaParceiro[]; max?: number }) {
  if (alertas.length === 0) return null;
  const parceiros = new Set(alertas.map((a) => a.parceiroId)).size;
  const primeiros = alertas.slice(0, max);
  return (
    <section
      aria-label="Precisa de você"
      className="mb-4 rounded-xl border border-warning-border bg-warning-bg/60 px-4 py-3"
    >
      <h2 className="mb-2 flex items-center gap-2 text-sm font-medium">
        <AlertCircle className="size-4 text-warning-fg" aria-hidden />
        Precisa de você
        <span className="font-normal text-fg-secondary">
          · {parceiros} parceiro{parceiros === 1 ? "" : "s"}
        </span>
      </h2>
      <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 xl:grid-cols-3">
        {primeiros.map((a) => (
          <li key={`${a.parceiroId}-${a.tipo}`} className="min-w-0 truncate">
            <Link
              href={`/parceiros/${a.parceiroId}`}
              prefetch={false}
              className="font-medium text-fg-primary hover:underline"
            >
              {a.nome}
            </Link>{" "}
            <span className="text-fg-secondary">— {a.rotulo}</span>
          </li>
        ))}
      </ul>
      {alertas.length > max && (
        <p className="mt-1.5 text-xs text-fg-secondary">
          E mais {alertas.length - max}. Cada um aparece em amarelo na linha do parceiro.
        </p>
      )}
    </section>
  );
}
