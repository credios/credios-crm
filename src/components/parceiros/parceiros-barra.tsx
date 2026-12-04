"use client";

import { LayoutGrid, List, Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { ChipPeriodo, OpcoesUnica } from "@/components/relatorios/filtros-ui";
import { ChipsAtivos, FilterChip, OpcoesFiltro, Toolbar } from "@/components/shared/toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PARCEIRO_SEGMENTO_LABEL, PARCEIRO_SEGMENTOS } from "@/lib/parceiros/constants";
import {
  FILTRO_PARCEIROS_ROTULO,
  FILTROS_PARCEIROS,
  RESPONSAVEL_EU,
  RESPONSAVEL_SEM_DONO,
  type FiltroParceiros,
} from "@/lib/parceiros/filtros";
import {
  ORDEM_ROTULO,
  ORDENS,
  SITUACAO_CONTRATO_ROTULO,
  SITUACAO_PORTAL_ROTULO,
  type Ordem,
} from "@/lib/parceiros/lista-regras";

type Props = {
  filtro: FiltroParceiros;
  contagem: Record<FiltroParceiros, number>;
  q: string;
  responsavel: string | null;
  /** Quem pode ser responsável. Vazio = o chip "Responsável" não aparece. */
  responsaveis: { id: string; nome: string }[];
  periodo: string;
  periodoRotulo: string;
  ordem: Ordem;
  visao: "lista" | "quadro";
};

const PERIODOS = [
  { valor: "30d", rotulo: "Últimos 30 dias" },
  { valor: "90d", rotulo: "Últimos 90 dias" },
  { valor: "mes_atual", rotulo: "Mês atual" },
  { valor: "mes_anterior", rotulo: "Mês anterior" },
  { valor: "trimestre", rotulo: "Trimestre atual" },
  { valor: "ano", rotulo: "Ano atual" },
  { valor: "ultimos_12m", rotulo: "Últimos 12 meses" },
  { valor: "custom", rotulo: "Personalizado" },
];

const PRODUTOS = [
  { valor: "CGI", rotulo: "Garantia de imóvel (CGI)" },
  { valor: "CONDOMINIO", rotulo: "Condomínio" },
  { valor: "ambos", rotulo: "Os dois" },
];

const INDICOU = [
  { valor: "sim", rotulo: "Indicou no período" },
  { valor: "nao", rotulo: "Não indicou no período" },
];

/**
 * Barra da lista de parceiros: estágio (com contadores), busca, período das
 * métricas, filtros (produto, contrato, portal, indicações, segmento,
 * responsável), ordenação e a troca lista/quadro. Tudo vai para a URL.
 */
export function ParceirosBarra({
  filtro,
  contagem,
  q,
  responsavel,
  responsaveis,
  periodo,
  periodoRotulo,
  ordem,
  visao,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [busca, setBusca] = useState(q);
  const primeira = useRef(true);

  function navegar(next: URLSearchParams) {
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
  }
  function ir(mudar: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params.toString());
    mudar(next);
    navegar(next);
  }
  const definir = (chave: string, valor: string | null | undefined) =>
    ir((p) => {
      if (valor) p.set(chave, valor);
      else p.delete(chave);
    });

  // Busca com 300 ms de espera, para não recarregar a lista a cada letra.
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const t = setTimeout(() => definir("q", busca.trim() || null), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);

  const opcoesSegmento = PARCEIRO_SEGMENTOS.map((s) => ({
    valor: s,
    rotulo: PARCEIRO_SEGMENTO_LABEL[s],
  }));
  const opcoesResponsavel = [
    { valor: RESPONSAVEL_EU, rotulo: "Minha carteira" },
    { valor: RESPONSAVEL_SEM_DONO, rotulo: "Sem responsável" },
    ...responsaveis.map((r) => ({ valor: r.id, rotulo: r.nome })),
  ];
  const opcoesContrato = Object.entries(SITUACAO_CONTRATO_ROTULO).map(([valor, rotulo]) => ({
    valor,
    rotulo,
  }));
  const opcoesPortal = Object.entries(SITUACAO_PORTAL_ROTULO).map(([valor, rotulo]) => ({
    valor,
    rotulo,
  }));
  const opcoesOrdem = ORDENS.map((o) => ({ valor: o, rotulo: ORDEM_ROTULO[o] }));

  const chip = (chave: string, rotulo: string, opcoes: { valor: string; rotulo: string }[]) => {
    const v = params.get(chave);
    const r = v ? opcoes.find((o) => o.valor === v)?.rotulo : undefined;
    return r ? [{ chave, rotulo: `${rotulo}: ${r}`, onRemover: () => definir(chave, null) }] : [];
  };
  const chips = [
    ...chip("produto", "Produto", PRODUTOS),
    ...chip("contrato", "Contrato", opcoesContrato),
    ...chip("portal", "Portal", opcoesPortal),
    ...chip("indicou", "Indicações", INDICOU),
    ...chip("segmento", "Segmento", opcoesSegmento),
    ...(responsaveis.length > 0 ? chip("responsavel", "Responsável", opcoesResponsavel) : []),
  ];

  const filtroUnico = (chave: string, label: string, opcoes: { valor: string; rotulo: string }[]) => {
    const v = params.get(chave);
    return (
      <FilterChip label={label} resumo={v ? opcoes.find((o) => o.valor === v)?.rotulo : undefined}>
        <OpcoesFiltro
          opcoes={opcoes}
          valor={v ? [v] : []}
          onChange={(x) => definir(chave, x[0] ?? null)}
        />
      </FilterChip>
    );
  };

  return (
    <>
      <div className="mb-2 max-w-full overflow-x-auto">
        <Tabs value={filtro} onValueChange={(v) => definir("filtro", v === "todos" ? null : String(v))}>
          <TabsList aria-label="Filtrar parceiros por estágio">
            {FILTROS_PARCEIROS.map((f) => (
              <TabsTrigger key={f} value={f} className="px-2.5">
                {FILTRO_PARCEIROS_ROTULO[f]}
                <span className="tabular-nums text-fg-tertiary">{contagem[f]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <Toolbar
        right={
          <div className="flex items-center rounded-lg border border-line p-0.5">
            <Button
              size="icon-sm"
              variant={visao === "lista" ? "tonal" : "ghost"}
              aria-label="Ver em lista"
              aria-pressed={visao === "lista"}
              onClick={() => definir("visao", null)}
            >
              <List className="size-4" />
            </Button>
            <Button
              size="icon-sm"
              variant={visao === "quadro" ? "tonal" : "ghost"}
              aria-label="Ver quadro dos prospects"
              aria-pressed={visao === "quadro"}
              onClick={() => definir("visao", "quadro")}
            >
              <LayoutGrid className="size-4" />
            </Button>
          </div>
        }
      >
        <div className="relative w-64">
          <Search
            aria-hidden
            className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-tertiary"
          />
          <Input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.currentTarget.value)}
            placeholder="Nome, empresa, e-mail ou documento"
            aria-label="Buscar parceiro"
            className="pl-8"
          />
        </div>

        <ChipPeriodo
          params={new URLSearchParams(params.toString())}
          navegar={navegar}
          opcoes={PERIODOS}
          atual={periodo}
          resumo={periodoRotulo}
        />
        {filtroUnico("produto", "Produto", PRODUTOS)}
        {filtroUnico("contrato", "Contrato", opcoesContrato)}
        {filtroUnico("portal", "Portal", opcoesPortal)}
        {filtroUnico("indicou", "Indicações", INDICOU)}
        {filtroUnico("segmento", "Segmento", opcoesSegmento)}
        {responsaveis.length > 0 && (
          <FilterChip
            label="Responsável"
            resumo={
              responsavel ? opcoesResponsavel.find((o) => o.valor === responsavel)?.rotulo : undefined
            }
          >
            <OpcoesFiltro
              opcoes={opcoesResponsavel}
              valor={responsavel ? [responsavel] : []}
              onChange={(v) => definir("responsavel", v[0] ?? null)}
            />
          </FilterChip>
        )}
        <FilterChip label="Ordenar" resumo={ordem === "recentes" ? undefined : ORDEM_ROTULO[ordem]}>
          <OpcoesUnica
            opcoes={opcoesOrdem}
            valor={ordem}
            onEscolher={(v) => definir("ordem", v === "recentes" ? null : v)}
          />
        </FilterChip>
      </Toolbar>
      <ChipsAtivos
        chips={chips}
        onLimpar={() =>
          ir((p) => {
            for (const k of ["produto", "contrato", "portal", "indicou", "segmento", "responsavel"])
              p.delete(k);
          })
        }
      />
    </>
  );
}
