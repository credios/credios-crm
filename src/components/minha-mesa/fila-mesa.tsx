"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { QueueGroup } from "./queue-group";
import { EmptyState } from "@/components/shared/empty-state";
import { GRUPOS, type GrupoFila, type GrupoMesa } from "@/lib/minha-mesa/grupos";
import { useGravarOrigem } from "@/lib/nav/origem";

type Props = {
  grupos: Record<GrupoMesa, GrupoFila>;
  /** A faxina é dosada por dia: quantas entraram hoje e quantas esperam. */
  faxina: { hoje: number; aguardando: number };
  somenteLeitura: boolean;
};

/**
 * A fila da Minha mesa: três grupos (Agora · Hoje · Decidir). Guarda quais
 * linhas já foram resolvidas ou estão encerrando (com "Desfazer" pendente) para
 * sumirem na hora, antes de o servidor responder. É a linha que some, não o
 * cliente: se ele escrever de novo, a linha nova aparece.
 */
export function FilaMesa({ grupos, faxina, somenteLeitura }: Props) {
  // A ficha mostra "Minha mesa /" na migalha e volta para cá (com os filtros).
  useGravarOrigem("Minha mesa");

  const router = useRouter();
  const [, startTransition] = useTransition();
  const [ocultos, setOcultos] = useState<ReadonlySet<string>>(new Set());

  function ocultar(chave: string) {
    setOcultos((prev) => new Set(prev).add(chave));
  }
  function reexibir(chave: string) {
    setOcultos((prev) => {
      const next = new Set(prev);
      next.delete(chave);
      return next;
    });
  }
  function resolvido(chave: string) {
    ocultar(chave);
    startTransition(() => router.refresh());
  }

  const vazia = GRUPOS.every((g) => {
    const { itens, total } = grupos[g];
    const escondidos = itens.filter((i) => ocultos.has(i.chave)).length;
    return total - escondidos <= 0;
  });

  if (vazia) {
    return (
      <div className="rounded-xl border border-line bg-card">
        <EmptyState
          title="Nada para fazer agora."
          description="Quando um lead precisar de você, ele aparece aqui."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {GRUPOS.map((g) => (
        <QueueGroup
          key={g}
          chave={g}
          total={grupos[g].total}
          itens={grupos[g].itens}
          somenteLeitura={somenteLeitura}
          ocultos={ocultos}
          onResolvido={resolvido}
          onOcultar={ocultar}
          onReexibir={reexibir}
          rodape={g === "decidir" ? rodapeFaxina(faxina) : undefined}
        />
      ))}
    </div>
  );
}

function rodapeFaxina({ hoje, aguardando }: { hoje: number; aguardando: number }) {
  if (hoje === 0 && aguardando === 0) return undefined;
  const partes: string[] = [];
  if (hoje > 0) partes.push(`${hoje} ${hoje === 1 ? "lead parado entrou" : "leads parados entraram"} hoje na faxina`);
  if (aguardando > 0) {
    partes.push(`${aguardando} ${aguardando === 1 ? "espera" : "esperam"} os próximos dias (até 20 por dia)`);
  }
  return partes.join("; ") + ".";
}
