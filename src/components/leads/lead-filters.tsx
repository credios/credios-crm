"use client";

import { ChevronDown, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useRef, useState, useTransition, type ReactNode } from "react";

import { ViewToggle } from "./view-toggle";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import {
  ChipsAtivos,
  FilterChip,
  OpcoesFiltro,
  Toolbar,
  type OpcaoFiltro,
} from "@/components/shared/toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { Perfil } from "@/lib/auth/types";
import { STATUS_LEAD_LABEL, UFS } from "@/lib/constants";
import {
  aplicarMudancas,
  buscandoEmTodosOsStatus,
  CHAVES_FILTRO,
  filtrosExtrasDoPerfil,
  filtrosFixosDoPerfil,
  fontesDoCanal,
  lerEstadoStatus,
  limparFiltros,
  montarChips,
  mudancasCanal,
  mudancasFonte,
  mudancasStatusSelecao,
  MUDANCAS_STATUS_ATIVOS,
  MUDANCAS_STATUS_TODOS,
  OPCOES_ATENDIMENTO,
  resumoStatus,
  SEM_DONO,
  type ChipLista,
  type ContextoChips,
  type FiltroExtra,
  type FonteRef,
  type MudancasUrl,
} from "@/lib/leads/filtros-lista";
import { PRODUTO_LABEL_CURTO, PRODUTOS_ATIVOS } from "@/lib/produtos";
import { statusRotulo } from "@/lib/status/visual";
import { CHANNELS } from "@/lib/tracking/taxonomy";
import { cn } from "@/lib/utils";

const DISPOSITIVOS = ["Mobile", "Desktop", "Tablet"];

type Consultor = { id: string; nome: string };

type Props = {
  /** Qual visão está aberta: o alternador leva para a outra. */
  visao: "lista" | "kanban";
  consultores: Consultor[];
  /** Fontes ativas do banco (`tracking_sources`). */
  sources: FonteRef[];
  perfil: Perfil;
  /** Quem está logado: "Meus leads". */
  userId: string;
  /** Lado direito da barra (a ordenação, no kanban). */
  right?: ReactNode;
};

/**
 * Barra de ferramentas de leads (plano de design, 3.4 e C11): alternador
 * Lista | Kanban, busca, três filtros fixos por perfil e "＋ Filtro". Os
 * filtros ativos aparecem numa segunda linha, removíveis. Abaixo de 768 px vira
 * busca + botão "Filtros (n)", que abre uma folha de baixo.
 *
 * Os nomes dos parâmetros da URL são os de sempre (`status`, `consultorId`,
 * `source`/`origem`, `channel`, `estado`, `produto`, `valorMin`, `dataDe`…).
 */
export function LeadFilters({ visao, consultores, sources, perfil, userId, right }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const statuses = useStatusConfig();

  const rotuloStatus = useCallback(
    (chave: string) => statusRotulo(chave, statuses, STATUS_LEAD_LABEL),
    [statuses],
  );

  function irPara(proximo: URLSearchParams) {
    const qs = proximo.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
  }

  function aplicar(mudancas: MudancasUrl) {
    irPara(aplicarMudancas(params, mudancas));
  }

  const ctx: ContextoChips = useMemo(
    () => ({
      consultores,
      fontes: sources,
      meuId: perfil === "marketing" ? null : userId,
      semAtendimento: perfil === "marketing",
      rotuloStatus,
      rotuloProduto: (v) => PRODUTO_LABEL_CURTO[v as keyof typeof PRODUTO_LABEL_CURTO] ?? v,
    }),
    [consultores, sources, perfil, userId, rotuloStatus],
  );

  const chips = useMemo(() => montarChips(params, ctx), [params, ctx]);
  const fixos = filtrosFixosDoPerfil(perfil);
  const emTodos = buscandoEmTodosOsStatus(params);

  function limparTudo() {
    irPara(limparFiltros(params));
  }

  const chavesEmAndamento = useMemo(
    () =>
      statuses
        .filter((s) => s.ativo !== false && !s.eTerminal)
        .sort((a, b) => a.ordem - b.ordem)
        .map((s) => s.key),
    [statuses],
  );

  const placeholder = perfil === "marketing" ? "Buscar por nome…" : "Buscar nome, CPF, telefone…";

  return (
    <>
      <Toolbar right={right}>
        <ViewToggle current={visao} className="hidden md:inline-flex" />
        <CampoBusca
          valorNaUrl={params.get("q") ?? ""}
          placeholder={placeholder}
          onBuscar={(q) => aplicar({ q: q || null })}
        />

        {/* Desktop: três filtros fixos + "＋ Filtro" */}
        <div className="hidden md:contents">
          {fixos.map((f) => {
            if (f === "status") {
              return <FiltroStatus key={f} params={params} aplicar={aplicar} />;
            }
            if (f === "consultor") {
              return (
                <FiltroConsultor
                  key={f}
                  params={params}
                  aplicar={aplicar}
                  consultores={consultores}
                  meuId={perfil === "marketing" ? null : userId}
                />
              );
            }
            if (f === "canal") {
              return <FiltroCanal key={f} params={params} aplicar={aplicar} fontes={sources} />;
            }
            return <FiltroProduto key={f} params={params} aplicar={aplicar} />;
          })}
          <MaisFiltros
            params={params}
            aplicar={aplicar}
            perfil={perfil}
            consultores={consultores}
            fontes={sources}
          />
        </div>

        {/* Celular: botão que abre a folha de filtros */}
        <FolhaDeFiltros
          params={params}
          perfil={perfil}
          consultores={consultores}
          fontes={sources}
          userId={userId}
          quantidade={chips.length}
          rotuloStatus={rotuloStatus}
          onAplicar={irPara}
          onLimpar={limparTudo}
        />
      </Toolbar>

      {emTodos && (
        <p className="-mt-1 mb-2 flex h-6 items-center gap-1.5 text-xs text-fg-tertiary">
          Buscando em todos os status ·
          <button
            type="button"
            onClick={() => aplicar(mudancasStatusSelecao(chavesEmAndamento))}
            className="text-text-link hover:underline"
          >
            limitar aos ativos
          </button>
        </p>
      )}

      <div className="hidden md:block">
        <ChipsAtivos
          chips={chips.map((c) => ({
            chave: c.chave,
            rotulo: c.rotulo,
            onRemover: () => aplicar(c.remover),
          }))}
          onLimpar={limparTudo}
        />
      </div>
      <EtiquetasRolaveis chips={chips} onRemover={(c) => aplicar(c.remover)} onLimpar={limparTudo} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------

function CampoBusca({
  valorNaUrl,
  placeholder,
  onBuscar,
}: {
  valorNaUrl: string;
  placeholder: string;
  onBuscar: (q: string) => void;
}) {
  const [q, setQ] = useState(valorNaUrl);
  const [sincronizado, setSincronizado] = useState(valorNaUrl);
  // Último texto que este campo mandou para a URL: a volta dele não conta como
  // mudança "de fora" (senão o campo desfaz o que a pessoa digitou no meio).
  const [enviado, setEnviado] = useState(valorNaUrl);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A URL mudou por fora ("Limpar tudo", navegação): o campo acompanha.
  if (sincronizado !== valorNaUrl) {
    setSincronizado(valorNaUrl);
    if (valorNaUrl !== enviado) {
      setQ(valorNaUrl);
      setEnviado(valorNaUrl);
    }
  }

  function buscar(valor: string) {
    setEnviado(valor);
    onBuscar(valor);
  }

  function digitar(valor: string) {
    setQ(valor);
    if (temporizador.current) clearTimeout(temporizador.current);
    // 300 ms depois da última tecla, como sempre foi: não buscar a cada letra.
    temporizador.current = setTimeout(() => buscar(valor.trim()), 300);
  }

  return (
    <div className="relative min-w-0 flex-1 md:w-60 md:flex-none md:transition-[width] md:duration-150 md:focus-within:w-80">
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-tertiary"
        aria-hidden
      />
      <Input
        type="search"
        data-busca
        value={q}
        onChange={(e) => digitar(e.currentTarget.value)}
        placeholder={placeholder}
        aria-label="Buscar leads"
        className="h-11 pr-8 pl-8 md:h-(--control-h) [&::-webkit-search-cancel-button]:hidden"
      />
      {q && (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => {
            if (temporizador.current) clearTimeout(temporizador.current);
            setQ("");
            buscar("");
          }}
          className="absolute top-1/2 right-1.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-fg-tertiary hover:bg-hover hover:text-fg-primary"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Filtros fixos (desktop)
// ---------------------------------------------------------------------------

type PropsFiltro = {
  params: URLSearchParams;
  aplicar: (mudancas: MudancasUrl) => void;
};

function FiltroStatus({ params, aplicar }: PropsFiltro) {
  const statuses = useStatusConfig();
  const estado = lerEstadoStatus(params);
  const rotulo = (chave: string) => statusRotulo(chave, statuses, STATUS_LEAD_LABEL);
  const resumo = resumoStatus(estado, rotulo, true);

  return (
    <FilterChip label={resumo ? "Status" : "Status: Ativos"} resumo={resumo} className="min-w-0">
      <CamposStatus params={params} onMudar={aplicar} />
    </FilterChip>
  );
}

/** "Ativos" / "Todos" e as caixas por status, em dois grupos (decisão 29). */
function CamposStatus({
  params,
  onMudar,
}: {
  params: URLSearchParams;
  onMudar: (mudancas: MudancasUrl) => void;
}) {
  const statuses = useStatusConfig();
  const estado = lerEstadoStatus(params);
  const ativos = useMemo(
    () => statuses.filter((s) => s.ativo !== false).sort((a, b) => a.ordem - b.ordem),
    [statuses],
  );

  const atalhos: OpcaoFiltro[] = [
    { valor: "ativos", rotulo: "Ativos" },
    { valor: "todos", rotulo: "Todos" },
  ];
  const opcoes: OpcaoFiltro[] = [
    ...ativos
      .filter((s) => !s.eTerminal)
      .map((s) => ({
        valor: s.key,
        rotulo: statusRotulo(s.key, statuses, STATUS_LEAD_LABEL),
        grupo: "Em andamento",
      })),
    ...ativos
      .filter((s) => s.eTerminal)
      .map((s) => ({
        valor: s.key,
        rotulo: statusRotulo(s.key, statuses, STATUS_LEAD_LABEL),
        grupo: "Encerrados",
      })),
  ];
  const ordem = new Map(ativos.map((s, i) => [s.key, i]));

  return (
    // As duas listas mostram tudo de uma vez (são 13 linhas): sem rolagem interna.
    <div className="[&_ul]:max-h-none">
      <OpcoesFiltro
        opcoes={atalhos}
        valor={estado.modo === "ativos" ? ["ativos"] : estado.modo === "todos" ? ["todos"] : []}
        onChange={(v) => onMudar(v[0] === "todos" ? MUDANCAS_STATUS_TODOS : MUDANCAS_STATUS_ATIVOS)}
      />
      <div className="my-1 h-px bg-line-subtle" />
      <OpcoesFiltro
        multi
        opcoes={opcoes}
        valor={estado.modo === "selecao" ? estado.chaves : []}
        onChange={(proximas) =>
          onMudar(
            mudancasStatusSelecao(
              [...proximas].sort((a, b) => (ordem.get(a) ?? 99) - (ordem.get(b) ?? 99)),
            ),
          )
        }
      />
    </div>
  );
}

/** Filtro de escolha única que fecha ao escolher. */
function FiltroUnico({
  rotulo,
  opcoes,
  valor,
  onChange,
}: {
  rotulo: string;
  opcoes: OpcaoFiltro[];
  valor: string | null;
  onChange: (valor: string | null) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const resumo = valor ? (opcoes.find((o) => o.valor === valor)?.rotulo ?? valor) : null;
  return (
    <FilterChip label={rotulo} resumo={resumo} open={aberto} onOpenChange={setAberto}>
      <OpcoesFiltro
        opcoes={opcoes}
        valor={valor ? [valor] : []}
        onChange={(v) => {
          onChange(v[0] ?? null);
          setAberto(false);
        }}
      />
    </FilterChip>
  );
}

function opcoesDeConsultor(consultores: Consultor[], meuId: string | null): OpcaoFiltro[] {
  return [
    ...(meuId ? [{ valor: meuId, rotulo: "Meus leads" }] : []),
    { valor: SEM_DONO, rotulo: "Sem dono" },
    ...consultores.filter((c) => c.id !== meuId).map((c) => ({ valor: c.id, rotulo: c.nome })),
  ];
}

function FiltroConsultor({
  params,
  aplicar,
  consultores,
  meuId,
}: PropsFiltro & { consultores: Consultor[]; meuId: string | null }) {
  const valor = params.get("consultorId");
  return (
    <FiltroUnico
      rotulo="Consultor"
      opcoes={opcoesDeConsultor(consultores, meuId)}
      valor={valor}
      onChange={(v) => aplicar({ consultorId: v })}
    />
  );
}

function FiltroProduto({ params, aplicar }: PropsFiltro) {
  return (
    <FiltroUnico
      rotulo="Produto"
      opcoes={PRODUTOS_ATIVOS.map((p) => ({ valor: p, rotulo: PRODUTO_LABEL_CURTO[p] }))}
      valor={params.get("produto")}
      onChange={(v) => aplicar({ produto: v })}
    />
  );
}

function canaisDisponiveis(fontes: FonteRef[]): string[] {
  // Só os canais que têm ao menos uma fonte ativa, na ordem da taxonomia.
  return Array.from(new Set(fontes.map((f) => f.channel))).sort(
    (a, b) =>
      (CHANNELS as readonly string[]).indexOf(a) - (CHANNELS as readonly string[]).indexOf(b),
  );
}

function FiltroCanal({ params, aplicar, fontes }: PropsFiltro & { fontes: FonteRef[] }) {
  return (
    <FiltroUnico
      rotulo="Canal"
      opcoes={canaisDisponiveis(fontes).map((c) => ({ valor: c, rotulo: c }))}
      valor={params.get("channel")}
      onChange={(v) => aplicar(mudancasCanal(params, v, fontes))}
    />
  );
}

// ---------------------------------------------------------------------------
// ＋ Filtro
// ---------------------------------------------------------------------------

const CAMPO =
  "h-(--control-h) w-full rounded-lg border border-line-strong bg-raised px-2 text-sm text-fg-primary outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30";

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <span className="block text-xs text-fg-tertiary">{rotulo}</span>
      {children}
    </div>
  );
}

function SelecaoNativa({
  value,
  onChange,
  opcoes,
  vazio = "Todos",
  className,
  rotulo,
}: {
  value: string;
  onChange: (valor: string) => void;
  opcoes: { valor: string; rotulo: string }[];
  vazio?: string;
  className?: string;
  rotulo: string;
}) {
  return (
    <select
      aria-label={rotulo}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      className={cn(CAMPO, className)}
    >
      <option value="">{vazio}</option>
      {opcoes.map((o) => (
        <option key={o.valor} value={o.valor}>
          {o.rotulo}
        </option>
      ))}
    </select>
  );
}

function inteiroOuNull(v: string | null): number | null {
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Os filtros menos usados: atendimento por IA, canal, fonte, UF, dispositivo, valor, período (e o
 * consultor, para o marketing). Trabalham sobre os parâmetros recebidos e
 * devolvem mudanças; quem usa decide se vão direto para a URL (rascunho do
 * "＋ Filtro", que aplica no botão) ou para a folha do celular.
 */
function CamposExtras({
  params,
  onMudar,
  extras,
  consultores,
  fontes,
  celular,
}: {
  params: URLSearchParams;
  onMudar: (mudancas: MudancasUrl) => void;
  extras: FiltroExtra[];
  consultores: Consultor[];
  fontes: FonteRef[];
  celular?: boolean;
}) {
  const canal = params.get("channel") ?? "";
  const fonte = params.get("source") ?? params.get("origem") ?? "";
  const altura = celular ? "h-11" : undefined;

  return (
    <>
      {extras.includes("atendimento") && (
        <Campo rotulo="Atendimento por IA">
          <SelecaoNativa
            rotulo="Atendimento por IA"
            className={altura}
            value={params.get("atendimento") ?? ""}
            onChange={(v) => onMudar({ atendimento: v || null })}
            opcoes={[...OPCOES_ATENDIMENTO]}
          />
        </Campo>
      )}
      {extras.includes("canal") && (
        <Campo rotulo="Canal">
          <SelecaoNativa
            rotulo="Canal"
            className={altura}
            value={canal}
            onChange={(v) => onMudar(mudancasCanal(params, v || null, fontes))}
            opcoes={canaisDisponiveis(fontes).map((c) => ({ valor: c, rotulo: c }))}
          />
        </Campo>
      )}
      {extras.includes("fonte") && (
        <Campo rotulo="Fonte">
          <SelecaoNativa
            rotulo="Fonte"
            className={altura}
            value={fonte}
            onChange={(v) => onMudar(mudancasFonte(v || null, fontes))}
            opcoes={fontesDoCanal(fontes, canal || null).map((f) => ({
              valor: f.source,
              rotulo: f.displayName,
            }))}
          />
        </Campo>
      )}
      {extras.includes("consultor") && (
        <Campo rotulo="Consultor">
          <SelecaoNativa
            rotulo="Consultor"
            className={altura}
            value={params.get("consultorId") ?? ""}
            onChange={(v) => onMudar({ consultorId: v || null })}
            opcoes={opcoesDeConsultor(consultores, null).map((o) => ({
              valor: o.valor,
              rotulo: o.rotulo,
            }))}
          />
        </Campo>
      )}
      {extras.includes("estado") && (
        <Campo rotulo="UF">
          <SelecaoNativa
            rotulo="UF"
            className={altura}
            value={params.get("estado") ?? ""}
            onChange={(v) => onMudar({ estado: v || null })}
            opcoes={UFS.map((u) => ({ valor: u, rotulo: u }))}
          />
        </Campo>
      )}
      {extras.includes("dispositivo") && (
        <Campo rotulo="Dispositivo">
          <SelecaoNativa
            rotulo="Dispositivo"
            className={altura}
            value={params.get("dispositivo") ?? ""}
            onChange={(v) => onMudar({ dispositivo: v || null })}
            opcoes={DISPOSITIVOS.map((d) => ({ valor: d, rotulo: d }))}
          />
        </Campo>
      )}
      {extras.includes("valor") && (
        <Campo rotulo="Valor buscado">
          <div className="grid grid-cols-2 gap-2">
            <MoneyInput
              decimals={0}
              aria-label="Valor mínimo"
              placeholder="mínimo"
              className={altura}
              value={inteiroOuNull(params.get("valorMin"))}
              onValueChange={(c) => onMudar({ valorMin: c == null ? null : String(c) })}
            />
            <MoneyInput
              decimals={0}
              aria-label="Valor máximo"
              placeholder="máximo"
              className={altura}
              value={inteiroOuNull(params.get("valorMax"))}
              onValueChange={(c) => onMudar({ valorMax: c == null ? null : String(c) })}
            />
          </div>
        </Campo>
      )}
      {extras.includes("periodo") && (
        <Campo rotulo="Criado entre">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              aria-label="Criado a partir de"
              min="1900-01-01"
              max="2100-12-31"
              value={params.get("dataDe") ?? ""}
              onChange={(e) => onMudar({ dataDe: e.currentTarget.value || null })}
              className={cn(CAMPO, altura)}
            />
            <input
              type="date"
              aria-label="Criado até"
              min="1900-01-01"
              max="2100-12-31"
              value={params.get("dataAte") ?? ""}
              onChange={(e) => onMudar({ dataAte: e.currentTarget.value || null })}
              className={cn(CAMPO, altura)}
            />
          </div>
        </Campo>
      )}
    </>
  );
}

/** Chaves da URL que o "＋ Filtro" controla (para aplicar o rascunho de uma vez). */
const CHAVES_EXTRAS: Record<FiltroExtra, string[]> = {
  atendimento: ["atendimento"],
  canal: ["channel"],
  fonte: ["source", "origem"],
  estado: ["estado"],
  dispositivo: ["dispositivo"],
  valor: ["valorMin", "valorMax"],
  periodo: ["dataDe", "dataAte"],
  consultor: ["consultorId"],
};

function MaisFiltros({
  params,
  aplicar,
  perfil,
  consultores,
  fontes,
}: PropsFiltro & { perfil: Perfil; consultores: Consultor[]; fontes: FonteRef[] }) {
  const [aberto, setAberto] = useState(false);
  const extras = filtrosExtrasDoPerfil(perfil);

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger
        className="inline-flex h-(--control-h) items-center gap-1 rounded-lg border border-dashed border-line-strong px-2.5 text-sm font-medium whitespace-nowrap text-fg-secondary outline-none transition-colors hover:bg-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <Plus className="size-3.5" aria-hidden />
        Filtro
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <RascunhoExtras
          params={params}
          extras={extras}
          consultores={consultores}
          fontes={fontes}
          onAplicar={(mudancas) => {
            aplicar(mudancas);
            setAberto(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function RascunhoExtras({
  params,
  extras,
  consultores,
  fontes,
  onAplicar,
}: {
  params: URLSearchParams;
  extras: FiltroExtra[];
  consultores: Consultor[];
  fontes: FonteRef[];
  onAplicar: (mudancas: MudancasUrl) => void;
}) {
  const [rascunho, setRascunho] = useState(() => new URLSearchParams(params.toString()));
  const chaves = extras.flatMap((e) => CHAVES_EXTRAS[e]);

  function mudar(m: MudancasUrl) {
    setRascunho((atual) => aplicarMudancas(atual, m));
  }

  return (
    <div className="space-y-3">
      <CamposExtras
        params={rascunho}
        onMudar={mudar}
        extras={extras}
        consultores={consultores}
        fontes={fontes}
      />
      <div className="flex items-center justify-between gap-2 pt-1">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => mudar(Object.fromEntries(chaves.map((k) => [k, null])))}
        >
          Limpar
        </Button>
        <Button
          variant="tonal"
          size="sm"
          onClick={() => onAplicar(Object.fromEntries(chaves.map((k) => [k, rascunho.get(k)])))}
        >
          Aplicar
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Celular
// ---------------------------------------------------------------------------

/** Etiquetas dos filtros ativos numa linha que rola na horizontal (celular). */
function EtiquetasRolaveis({
  chips,
  onRemover,
  onLimpar,
}: {
  chips: ChipLista[];
  onRemover: (chip: ChipLista) => void;
  onLimpar: () => void;
}) {
  if (chips.length === 0) return null;
  return (
    <div className="-mt-1 mb-3 flex items-center gap-1.5 overflow-x-auto pb-1 md:hidden">
      {chips.map((c) => (
        <span
          key={c.chave}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-selected pr-1 pl-2 text-xs font-medium text-primary-soft-fg"
        >
          {c.rotulo}
          <button
            type="button"
            aria-label={`Remover filtro ${c.rotulo}`}
            onClick={() => onRemover(c)}
            className="inline-flex size-6 items-center justify-center rounded-sm hover:bg-primary-soft-hover"
          >
            <X className="size-3.5" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={onLimpar}
        className="shrink-0 px-1 text-xs text-text-link hover:underline"
      >
        Limpar tudo
      </button>
    </div>
  );
}

function FolhaDeFiltros({
  params,
  perfil,
  consultores,
  fontes,
  userId,
  quantidade,
  rotuloStatus,
  onAplicar,
  onLimpar,
}: {
  params: URLSearchParams;
  perfil: Perfil;
  consultores: Consultor[];
  fontes: FonteRef[];
  userId: string;
  quantidade: number;
  rotuloStatus: (chave: string) => string;
  onAplicar: (proximo: URLSearchParams) => void;
  onLimpar: () => void;
}) {
  const [aberta, setAberta] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        className="h-11 shrink-0 px-3 md:hidden"
        onClick={() => setAberta(true)}
      >
        <SlidersHorizontal className="size-4" aria-hidden />
        {quantidade > 0 ? `Filtros (${quantidade})` : "Filtros"}
      </Button>
      <Sheet open={aberta} onOpenChange={setAberta}>
        <SheetContent side="bottom" className="max-h-[90dvh] rounded-t-xl md:hidden">
          <FolhaConteudo
            key={String(aberta)}
            params={params}
            perfil={perfil}
            consultores={consultores}
            fontes={fontes}
            userId={userId}
            rotuloStatus={rotuloStatus}
            onAplicar={(p) => {
              onAplicar(p);
              setAberta(false);
            }}
            onLimpar={() => {
              onLimpar();
              setAberta(false);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

function FolhaConteudo({
  params,
  perfil,
  consultores,
  fontes,
  userId,
  rotuloStatus,
  onAplicar,
  onLimpar,
}: {
  params: URLSearchParams;
  perfil: Perfil;
  consultores: Consultor[];
  fontes: FonteRef[];
  userId: string;
  rotuloStatus: (chave: string) => string;
  onAplicar: (proximo: URLSearchParams) => void;
  onLimpar: () => void;
}) {
  const [rascunho, setRascunho] = useState(() => new URLSearchParams(params.toString()));
  const [statusAberto, setStatusAberto] = useState(false);
  const fixos = filtrosFixosDoPerfil(perfil);
  // Na folha tudo cabe numa lista só: os fixos que não são status, e os extras.
  const extras = filtrosExtrasDoPerfil(perfil);
  const meuId = perfil === "marketing" ? null : userId;

  function mudar(m: MudancasUrl) {
    setRascunho((atual) => aplicarMudancas(atual, m));
  }

  const resumo = resumoStatus(lerEstadoStatus(rascunho), rotuloStatus, false) ?? "Ativos";

  return (
    <>
      <SheetHeader className="pb-0">
        <SheetTitle className="text-base font-semibold">Filtros</SheetTitle>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4">
        <Campo rotulo="Status">
          <button
            type="button"
            onClick={() => setStatusAberto((a) => !a)}
            aria-expanded={statusAberto}
            className={cn(CAMPO, "flex h-11 items-center justify-between text-left")}
          >
            <span className="truncate">{resumo}</span>
            <ChevronDown
              className={cn("size-4 shrink-0 text-fg-tertiary transition-transform", statusAberto && "rotate-180")}
              aria-hidden
            />
          </button>
          {statusAberto && (
            <div className="mt-1 rounded-lg border border-line p-1">
              <CamposStatus params={rascunho} onMudar={mudar} />
            </div>
          )}
        </Campo>

        {fixos.includes("consultor") && (
          <Campo rotulo="Consultor">
            <SelecaoNativa
              rotulo="Consultor"
              className="h-11"
              value={rascunho.get("consultorId") ?? ""}
              onChange={(v) => mudar({ consultorId: v || null })}
              opcoes={opcoesDeConsultor(consultores, meuId)}
            />
          </Campo>
        )}
        {fixos.includes("canal") && (
          <Campo rotulo="Canal">
            <SelecaoNativa
              rotulo="Canal"
              className="h-11"
              value={rascunho.get("channel") ?? ""}
              onChange={(v) => mudar(mudancasCanal(rascunho, v || null, fontes))}
              opcoes={canaisDisponiveis(fontes).map((c) => ({ valor: c, rotulo: c }))}
            />
          </Campo>
        )}
        <Campo rotulo="Produto">
          <SelecaoNativa
            rotulo="Produto"
            className="h-11"
            value={rascunho.get("produto") ?? ""}
            onChange={(v) => mudar({ produto: v || null })}
            opcoes={PRODUTOS_ATIVOS.map((p) => ({ valor: p, rotulo: PRODUTO_LABEL_CURTO[p] }))}
          />
        </Campo>

        <CamposExtras
          params={rascunho}
          onMudar={mudar}
          extras={extras}
          consultores={consultores}
          fontes={fontes}
          celular
        />
      </div>
      <div className="flex gap-2 border-t border-line-subtle p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <Button variant="outline" className="h-11 flex-1" onClick={onLimpar}>
          Limpar tudo
        </Button>
        <Button
          className="h-11 flex-1"
          onClick={() =>
            onAplicar(
              aplicarMudancas(
                params,
                Object.fromEntries(CHAVES_FILTRO.map((k) => [k, rascunho.get(k)])),
              ),
            )
          }
        >
          Aplicar
        </Button>
      </div>
    </>
  );
}

