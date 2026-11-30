"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { ChipsAtivos, FilterChip, OpcoesFiltro, Toolbar } from "@/components/shared/toolbar";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  PARCEIRO_SEGMENTO_LABEL,
  PARCEIRO_SEGMENTOS,
} from "@/lib/parceiros/constants";
import {
  FILTRO_PARCEIROS_ROTULO,
  FILTROS_PARCEIROS,
  RESPONSAVEL_SEM_DONO,
  type FiltroParceiros,
} from "@/lib/parceiros/filtros";

type Props = {
  filtro: FiltroParceiros;
  contagem: Record<FiltroParceiros, number>;
  q: string;
  segmento: string | null;
  responsavel: string | null;
  /** Quem pode ser responsável. Vazio = o chip "Responsável" não aparece. */
  responsaveis: { id: string; nome: string }[];
};

/**
 * Barra da lista de parceiros: uma fileira de filtros com contador
 * (Todos · Triagem · Em andamento · Ativos · Perdidos), a busca por nome ou
 * empresa e os filtros de segmento e responsável. Tudo vai para a URL; a
 * lista é montada no servidor.
 */
export function ParceirosBarra({
  filtro,
  contagem,
  q,
  segmento,
  responsavel,
  responsaveis,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [busca, setBusca] = useState(q);
  const primeira = useRef(true);

  function ir(mudar: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params.toString());
    mudar(next);
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
  }

  // Busca com 300 ms de espera, para não recarregar a lista a cada letra.
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const t = setTimeout(
      () =>
        ir((p) => {
          if (busca.trim()) p.set("q", busca.trim());
          else p.delete("q");
        }),
      300,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);

  const opcoesSegmento = PARCEIRO_SEGMENTOS.map((s) => ({
    valor: s,
    rotulo: PARCEIRO_SEGMENTO_LABEL[s],
  }));
  const opcoesResponsavel = [
    { valor: RESPONSAVEL_SEM_DONO, rotulo: "Sem dono" },
    ...responsaveis.map((r) => ({ valor: r.id, rotulo: r.nome })),
  ];
  const rotuloSegmento = segmento
    ? opcoesSegmento.find((o) => o.valor === segmento)?.rotulo
    : undefined;
  const rotuloResponsavel = responsavel
    ? opcoesResponsavel.find((o) => o.valor === responsavel)?.rotulo
    : undefined;

  const chips = [
    ...(rotuloSegmento
      ? [
          {
            chave: "segmento",
            rotulo: `Segmento: ${rotuloSegmento}`,
            onRemover: () => ir((p) => p.delete("segmento")),
          },
        ]
      : []),
    ...(rotuloResponsavel
      ? [
          {
            chave: "responsavel",
            rotulo: `Responsável: ${rotuloResponsavel}`,
            onRemover: () => ir((p) => p.delete("responsavel")),
          },
        ]
      : []),
  ];

  return (
    <>
      <Toolbar>
        <div className="max-w-full overflow-x-auto">
        <Tabs
          value={filtro}
          onValueChange={(v) =>
            ir((p) => {
              if (v === "todos") p.delete("filtro");
              else p.set("filtro", String(v));
              // o link antigo (?status=…) some quando a pessoa escolhe um filtro
              p.delete("status");
            })
          }
        >
          <TabsList aria-label="Filtrar parceiros">
            {FILTROS_PARCEIROS.map((f) => (
              <TabsTrigger key={f} value={f} className="px-2.5">
                {FILTRO_PARCEIROS_ROTULO[f]}
                <span className="tabular-nums text-fg-tertiary">{contagem[f]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        </div>

        <div className="relative w-64">
          <Search
            aria-hidden
            className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-tertiary"
          />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.currentTarget.value)}
            placeholder="Buscar nome ou empresa"
            aria-label="Buscar parceiro por nome ou empresa"
            className="pl-8"
          />
        </div>

        <FilterChip label="Segmento" resumo={rotuloSegmento}>
          <OpcoesFiltro
            opcoes={opcoesSegmento}
            valor={segmento ? [segmento] : []}
            onChange={(v) =>
              ir((p) => {
                if (v[0]) p.set("segmento", v[0]);
                else p.delete("segmento");
              })
            }
          />
        </FilterChip>

        {responsaveis.length > 0 && (
          <FilterChip label="Responsável" resumo={rotuloResponsavel}>
            <OpcoesFiltro
              opcoes={opcoesResponsavel}
              valor={responsavel ? [responsavel] : []}
              onChange={(v) =>
                ir((p) => {
                  if (v[0]) p.set("responsavel", v[0]);
                  else p.delete("responsavel");
                })
              }
            />
          </FilterChip>
        )}
      </Toolbar>
      <ChipsAtivos
        chips={chips}
        onLimpar={() =>
          ir((p) => {
            p.delete("segmento");
            p.delete("responsavel");
          })
        }
      />
    </>
  );
}
