"use client";

import { Check, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { FilterChip, OpcoesFiltro, type OpcaoFiltro } from "@/components/shared/toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { PopoverClose } from "@/components/ui/popover";
import { PRODUTO_LABEL_CURTO, PRODUTOS_ATIVOS } from "@/lib/produtos";
import {
  comParams,
  listaDoParam,
  listaParaParam,
} from "@/lib/reports/filtros-chips";

// Peças das barras de filtro dos relatórios (plano de design, 5.8): um chip por
// filtro, numa linha só. Cada chip lê e escreve os mesmos parâmetros da URL de
// sempre — `navegar` vem de `useFiltrosRelatorio` (transicao-filtros.tsx).

export type Navegar = (next: URLSearchParams) => void;

/**
 * Lista de escolha única. Escolher fecha o menu (o filtro de escolha única não
 * pede mais nada); `manterAberto` lista as opções que pedem um segundo passo,
 * como "Período personalizado" (as datas).
 */
export function OpcoesUnica({
  opcoes,
  valor,
  onEscolher,
  manterAberto = [],
}: {
  opcoes: OpcaoFiltro[];
  valor: string | null;
  onEscolher: (valor: string) => void;
  manterAberto?: string[];
}) {
  return (
    <ul role="listbox" className="max-h-96 overflow-y-auto">
      {opcoes.map((o) => {
        const marcado = o.valor === valor;
        const classe =
          "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-hover";
        const conteudo = (
          <>
            <span aria-hidden className="flex size-4 shrink-0 items-center justify-center text-primary">
              {marcado && <Check className="size-3.5" strokeWidth={2.5} />}
            </span>
            <span className="truncate">{o.rotulo}</span>
          </>
        );
        return (
          <li key={o.valor} role="presentation">
            {manterAberto.includes(o.valor) ? (
              <button
                type="button"
                role="option"
                aria-selected={marcado}
                className={classe}
                onClick={() => onEscolher(o.valor)}
              >
                {conteudo}
              </button>
            ) : (
              <PopoverClose
                role="option"
                aria-selected={marcado}
                className={classe}
                onClick={() => onEscolher(o.valor)}
              >
                {conteudo}
              </PopoverClose>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Data de uma ponta do período personalizado. */
export function CampoData({
  rotulo,
  valor,
  onChange,
  min,
  max,
}: {
  rotulo: string;
  valor: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
}) {
  return (
    <label className="block space-y-1 px-1 pt-1 text-xs text-fg-secondary">
      {rotulo}
      <Input
        type="date"
        value={valor}
        min={min}
        max={max}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </label>
  );
}

/**
 * Chip de período: a lista de presets e, no personalizado, as duas datas.
 * Parâmetros da URL: `periodo`, `dataDe`, `dataAte` (os de sempre).
 */
export function ChipPeriodo({
  params,
  navegar,
  opcoes,
  atual,
  resumo,
  personalizado = "custom",
  className,
}: {
  params: URLSearchParams;
  navegar: Navegar;
  opcoes: OpcaoFiltro[];
  /** Valor escolhido hoje (já resolvido para o padrão da tela). */
  atual: string;
  resumo: string;
  /** Valor do preset que abre as datas. */
  personalizado?: string;
  className?: string;
}) {
  const dataDe = params.get("dataDe") ?? "";
  const dataAte = params.get("dataAte") ?? "";

  function escolher(valor: string) {
    if (valor === personalizado) {
      navegar(comParams(params, { periodo: valor }));
    } else {
      // Sai do personalizado: as datas deixam de valer e saem da URL.
      navegar(comParams(params, { periodo: valor, dataDe: null, dataAte: null }));
    }
  }

  return (
    <FilterChip label="Período" resumo={resumo} className={className}>
      <OpcoesUnica
        opcoes={opcoes}
        valor={atual}
        onEscolher={escolher}
        manterAberto={[personalizado]}
      />
      {atual === personalizado && (
        <div className="mt-1 grid grid-cols-2 gap-2 border-t border-line-subtle px-1 pb-1">
          <CampoData
            rotulo="De"
            valor={dataDe}
            max={dataAte || undefined}
            onChange={(v) => navegar(comParams(params, { dataDe: v || null }))}
          />
          <CampoData
            rotulo="Até"
            valor={dataAte}
            min={dataDe || undefined}
            onChange={(v) => navegar(comParams(params, { dataAte: v || null }))}
          />
        </div>
      )}
    </FilterChip>
  );
}

/** Chip de produto: Todos, CGI, Condomínio. */
export function ChipProduto({
  params,
  navegar,
  resumo,
}: {
  params: URLSearchParams;
  navegar: Navegar;
  resumo: string | null;
}) {
  const opcoes: OpcaoFiltro[] = [
    { valor: "__todos__", rotulo: "Todos os produtos" },
    ...PRODUTOS_ATIVOS.map((p) => ({ valor: p, rotulo: PRODUTO_LABEL_CURTO[p] })),
  ];
  return (
    <FilterChip label="Produto" resumo={resumo}>
      <OpcoesUnica
        opcoes={opcoes}
        valor={params.get("produto") ?? "__todos__"}
        onEscolher={(v) => navegar(comParams(params, { produto: v === "__todos__" ? null : v }))}
      />
    </FilterChip>
  );
}

/** Chip de seleção múltipla gravada como lista separada por vírgula. */
export function ChipLista({
  label,
  parametro,
  params,
  navegar,
  opcoes,
  resumo,
  className,
}: {
  label: string;
  parametro: string;
  params: URLSearchParams;
  navegar: Navegar;
  opcoes: OpcaoFiltro[];
  resumo: string | null;
  className?: string;
}) {
  return (
    <FilterChip label={label} resumo={resumo} className={className}>
      <OpcoesFiltro
        multi
        opcoes={opcoes}
        valor={listaDoParam(params.get(parametro))}
        onChange={(v) => navegar(comParams(params, { [parametro]: listaParaParam(v) }))}
      />
    </FilterChip>
  );
}

/**
 * Campo de valor em reais inteiros. O campo é local e só aplica 600 ms depois
 * da última tecla (ou ao sair / Enter): antes cada tecla navegava e recalculava
 * o relatório inteiro no servidor. O valor da URL é em centavos.
 */
export function CampoValor({
  rotulo,
  centavos,
  onCommit,
}: {
  rotulo: string;
  /** Valor da URL (centavos), ou "" quando não há. */
  centavos: string;
  onCommit: (centavos: number | null) => void;
}) {
  const daUrl = centavos ? Number(centavos) : null;
  const [valor, setValor] = useState<number | null>(daUrl);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aplicado = useRef<number | null>(daUrl);

  // Filtro mudou por fora (ex.: "Limpar") → acompanha.
  useEffect(() => {
    aplicado.current = daUrl;
    setValor(daUrl); // eslint-disable-line react-hooks/set-state-in-effect
  }, [daUrl]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function aplicar(v: number | null) {
    if (timer.current) clearTimeout(timer.current);
    if (v === aplicado.current) return;
    aplicado.current = v;
    onCommit(v);
  }

  return (
    <label className="block space-y-1 px-1 pt-1 text-xs text-fg-secondary">
      {rotulo}
      <MoneyInput
        decimals={0}
        value={valor}
        onValueChange={(v) => {
          setValor(v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => aplicar(v), 600);
        }}
        onBlur={() => aplicar(valor)}
        onKeyDown={(e) => {
          if (e.key === "Enter") aplicar(valor);
        }}
      />
    </label>
  );
}

/** "Atualizando…" enquanto os filtros novos carregam, e "Limpar" quando há filtro. */
export function RodapeDosFiltros({
  pendente,
  filtrado,
  onLimpar,
  children,
}: {
  pendente: boolean;
  filtrado: boolean;
  onLimpar: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      {children}
      {pendente && (
        <span role="status" className="flex items-center gap-1.5 text-xs text-fg-tertiary">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Atualizando…
        </span>
      )}
      {filtrado && (
        <Button variant="ghost" size="sm" onClick={onLimpar}>
          <X className="size-3.5" aria-hidden /> Limpar
        </Button>
      )}
    </>
  );
}
