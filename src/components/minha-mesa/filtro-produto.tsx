import Link from "next/link";

import { cn } from "@/lib/utils";
import {
  PRODUTO_LABEL_CURTO,
  PRODUTOS_ATIVOS,
  type Produto,
} from "@/lib/produtos";

type Props = {
  atual: Produto | null;
  /** Consultor visualizado (?consultor=) — preservado ao trocar o produto. */
  consultorParam: string | null;
  /** Página que recebe o filtro (default: Minha Mesa). */
  base?: string;
};

/**
 * Alternador de produto [Todos | CGI | Condomínio] (Mesa, Em negociação). É o
 * segmentado do sistema (mesmo desenho das abas), feito de links: a página é
 * renderizada no servidor e o produto vai na URL.
 */
export function FiltroProdutoMesa({ atual, consultorParam, base = "/minha-mesa" }: Props) {
  const opcoes: { valor: Produto | null; label: string }[] = [
    { valor: null, label: "Todos" },
    ...PRODUTOS_ATIVOS.map((p) => ({ valor: p, label: PRODUTO_LABEL_CURTO[p] })),
  ];
  return (
    <nav
      aria-label="Filtrar por produto"
      className="inline-flex h-8 items-center rounded-lg bg-muted p-0.5"
    >
      {opcoes.map((o) => {
        const q = new URLSearchParams();
        if (consultorParam) q.set("consultor", consultorParam);
        if (o.valor) q.set("produto", o.valor);
        const ativo = o.valor === atual;
        return (
          <Link
            key={o.label}
            href={`${base}${q.size ? `?${q.toString()}` : ""}`}
            prefetch={false}
            aria-current={ativo ? "page" : undefined}
            className={cn(
              "inline-flex h-7 items-center rounded-md border border-transparent px-2.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              ativo
                ? "bg-raised text-fg-primary shadow-elev-sm"
                : "text-fg-secondary hover:text-fg-primary",
            )}
          >
            {o.label}
          </Link>
        );
      })}
    </nav>
  );
}
