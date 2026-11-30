import type { ReactNode } from "react";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type ItemLegenda = { nome: string; cor: string };

/**
 * Legenda de gráfico (plano de design, 5.20): quadrado de 8 px e o nome. Fica
 * à direita do título; a identidade de uma série nunca depende só da cor.
 */
export function Legenda({
  itens,
  className,
}: {
  itens: ItemLegenda[];
  className?: string;
}) {
  if (itens.length === 0) return null;
  return (
    <ul
      className={cn(
        "flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-fg-secondary",
        className,
      )}
    >
      {itens.map((i) => (
        <li key={i.nome} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-[2px]"
            style={{ background: i.cor }}
          />
          {i.nome}
        </li>
      ))}
    </ul>
  );
}

/**
 * Moldura de um bloco de análise: cartão com título, descrição de uma linha,
 * legenda ou ação à direita. `flush` é para tabela: o conteúdo encosta nas
 * bordas do cartão.
 */
export function ChartCard({
  titulo,
  descricao,
  legenda,
  acao,
  flush,
  children,
  className,
}: {
  titulo: ReactNode;
  descricao?: ReactNode;
  legenda?: ItemLegenda[];
  acao?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const direita = acao ?? (legenda && legenda.length > 0 ? <Legenda itens={legenda} /> : null);
  return (
    <Card className={cn("min-w-0 gap-3", className)}>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        {descricao && (
          <CardDescription className="text-xs text-fg-secondary">{descricao}</CardDescription>
        )}
        {direita && <CardAction>{direita}</CardAction>}
      </CardHeader>
      <CardContent className={cn(flush && "px-0")}>{children}</CardContent>
    </Card>
  );
}

/** Estado vazio de um bloco: uma linha, no lugar do conteúdo. */
export function VazioDoBloco({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-fg-tertiary">{children}</p>;
}
