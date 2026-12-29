/* eslint-disable react-hooks/incompatible-library */
// useReactTable retorna funções não-memoizáveis — limitação conhecida da lib.
"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  MessageCircle,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, useTransition, type MouseEvent } from "react";

import { ConsultorAvatar, nomeCurto } from "./lead-consultor";
import { LeadBulkActions } from "./lead-bulk-actions";
import { LeadFilters } from "./lead-filters";
import { MobileLeadCards } from "./mobile-lead-cards";
import { StatusBadge } from "./status-badge";
import { IaBadge } from "@/components/leads/ia-badge";
import { PerfilBadge } from "@/components/leads/perfil-badge";
import { Money } from "@/components/shared/money";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableFooter, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Dica } from "@/components/ui/tooltip";
import type { Perfil } from "@/lib/auth/types";
import { formatDateTimeBr } from "@/lib/formatters/date";
import { formatPhoneNacional, whatsappUrl } from "@/lib/formatters/phone";
import {
  aplicarMudancas,
  faixaDaPagina,
  lerOrdenacao,
  limparFiltros,
  proximaOrdenacao,
  temFiltroAtivo,
  type FonteRef,
} from "@/lib/leads/filtros-lista";
import type { LeadRow, ListLeadsResult } from "@/lib/leads/list-leads";
import type { SortLeadKey } from "@/lib/leads/sort-options";
import { atrasoDoLead, tempoRelativo } from "@/lib/leads/tempo-relativo";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";
import { gravarOrigem } from "@/lib/nav/origem";
import { useLeadsRealtime } from "@/lib/realtime/use-leads-realtime";
import { cn } from "@/lib/utils";

type Props = {
  result: ListLeadsResult;
  consultores: { id: string; nome: string }[];
  /** Fontes ativas do banco (`tracking_sources`). */
  sources: FonteRef[];
  perfil: Perfil;
  /** Quem está logado ("Meus leads"). */
  userId: string;
};

/**
 * O que cada coluna sabe de si, além do que o TanStack pede. Conforme a tabela
 * estreita, saem, nesta ordem: o nome do consultor (sobram as iniciais, 1.220 px),
 * o número do WhatsApp (vira ícone, 978 px), Origem (1.076 px) e Criado
 * (1.160 px). As quedas seguem a largura da tabela (container query), não a da
 * janela. O nome do lead absorve o que sobra e fica com 214 px ou mais em
 * qualquer largura.
 *
 * As larguras vêm do conteúdo real, medido em produção (fonte de 14 px):
 * Status 240 (o "Aguardando documentação" pede 240 de célula: ícone, texto e
 * respiro), Valor 96 (o "R$ 880 mil" pede ~90), WhatsApp 144 (o telefone),
 * Últ. contato 132 (o "● sem contato" vermelho pede 130). Com 216, 88, 132 e
 * 116 esses textos saíam cortados com reticências. Consultor tem 120 com o
 * nome ("Rodrigo A.", abreviado a partir de 10 letras) e 48 só com o círculo.
 */
type MetaColuna = {
  /** Largura do <col>: a coluna do nome não tem, ela absorve o que sobra. */
  col?: string;
  /** Classe de <th> e <td> (para esconder por largura). */
  celula?: string;
  /** Chave de ordenação ao clicar no cabeçalho. */
  ordem?: SortLeadKey;
  numerico?: boolean;
};

const meta = (m: MetaColuna): MetaColuna => m;

export function LeadList({ result, consultores, sources, perfil, userId }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const statuses = useStatusConfig();

  useLeadsRealtime();

  // A ficha mostra "Leads /" e volta para esta lista, com os filtros de agora.
  const queryAtual = params.toString();
  useEffect(() => {
    gravarOrigem("Leads");
  }, [queryAtual]);

  const data = result.data;
  const { page, pageSize, total, totalPages } = result.pagination;
  const ordenacao = lerOrdenacao(params);
  const filtrado = temFiltroAtivo(params) || !!params.get("q");
  const podeCriar = perfil !== "marketing";
  const mostrarConsultor = perfil !== "consultor";

  const selectedIds = Object.keys(rowSelection).filter((k) => rowSelection[k]);
  const selectedLeads = useMemo(
    () => data.filter((l) => selectedIds.includes(l.id)),
    [data, selectedIds],
  );

  function navegar(proximo: URLSearchParams) {
    const qs = proximo.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname));
  }

  function ordenar(chave: SortLeadKey) {
    const prox = proximaOrdenacao(ordenacao, chave);
    startTransition(() =>
      router.replace(
        `${pathname}?${aplicarMudancas(params, { sortBy: prox.sortBy, sortDir: prox.sortDir })}`,
      ),
    );
  }

  function irParaPagina(destino: number) {
    navegar(aplicarMudancas(params, { page: String(destino) }));
  }

  function limparTudo() {
    startTransition(() => {
      const qs = limparFiltros(params).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  /** A linha inteira abre a ficha; o nome é o link para leitor de tela e teclado. */
  function abrirFicha(e: MouseEvent, id: string) {
    if ((e.target as HTMLElement).closest("a, button, input, label")) return;
    const href = `/leads/${id}`;
    if (e.metaKey || e.ctrlKey) window.open(href, "_blank", "noopener");
    else router.push(href);
  }

  const columns = useMemo<ColumnDef<LeadRow>[]>(() => {
    const cols: ColumnDef<LeadRow>[] = [
      {
        id: "select",
        meta: meta({ col: "w-9", celula: "px-2.5" }),
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllRowsSelected()}
            onCheckedChange={(v) => table.toggleAllRowsSelected(v === true)}
            aria-label="Selecionar todos"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(v) => row.toggleSelected(v === true)}
            aria-label={`Selecionar ${row.original.nome}`}
          />
        ),
      },
      {
        id: "nome",
        header: "Nome",
        meta: meta({ ordem: "nome" }),
        cell: ({ row }) => {
          const lead = row.original;
          const url = whatsappUrl(lead.whatsapp);
          return (
            <>
              <div className="flex min-w-0 items-center gap-1.5">
                <Link
                  href={`/leads/${lead.id}`}
                  className="min-w-0 truncate font-medium text-fg-primary hover:underline"
                  title={lead.nome}
                >
                  {lead.nome}
                </Link>
                {lead.produto !== "CGI" && (
                  <Badge variant="outline" className="shrink-0">
                    {PRODUTO_LABEL_CURTO[lead.produto as Produto] ?? lead.produto}
                  </Badge>
                )}
                <IaBadge etiqueta={lead.atendimentoIa} className="shrink-0" />
                {lead.valoresSuspeitosPendentes && (
                  <Dica texto="Valores suspeitos: aguardando revisão.">
                    <CircleAlert
                      className="size-3.5 shrink-0 text-warning-fg"
                      aria-label="Valores suspeitos: aguardando revisão"
                    />
                  </Dica>
                )}
              </div>
              {/* Atalhos que aparecem no hover e no foco (a linha inteira já abre a ficha). */}
              <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5 bg-hover pl-1 opacity-0 group-hover/row:opacity-100 group-data-[state=selected]/row:bg-selected focus-within:opacity-100">
                {url && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir WhatsApp de ${lead.nome}`}
                    title="Abrir WhatsApp"
                    className="inline-flex size-6 items-center justify-center rounded-md text-fg-tertiary hover:bg-muted hover:text-fg-primary"
                  >
                    <MessageCircle className="size-3.5" aria-hidden />
                  </a>
                )}
                <a
                  href={`/leads/${lead.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Abrir ${lead.nome} em nova aba`}
                  title="Abrir em nova aba"
                  className="inline-flex size-6 items-center justify-center rounded-md text-fg-tertiary hover:bg-muted hover:text-fg-primary"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </div>
            </>
          );
        },
      },
      {
        id: "perfil",
        header: "Perfil",
        meta: meta({ col: "w-16", celula: "px-2" }),
        cell: ({ row }) => <PerfilBadge perfil={row.original.perfilLead} compacto />,
      },
      {
        id: "status",
        header: "Status",
        meta: meta({ col: "w-[240px]", ordem: "status" }),
        cell: ({ row }) => <StatusBadge status={row.original.status} variant="inline" />,
      },
      {
        id: "valor",
        header: "Valor",
        meta: meta({ col: "w-[96px]", celula: "px-2", ordem: "valor_credito", numerico: true }),
        cell: ({ row }) => (
          <Money centavos={row.original.valorCreditoCentavos} className="font-medium" />
        ),
      },
      {
        id: "whatsapp",
        // O número cai para um ícone quando a tabela estreita (978 px).
        header: () => <span className="@max-[977px]:sr-only">WhatsApp</span>,
        meta: meta({ col: "w-11 @min-[978px]:w-[144px]" }),
        cell: ({ row }) => {
          const url = whatsappUrl(row.original.whatsapp);
          if (!url) return null;
          const numero = formatPhoneNacional(row.original.whatsapp);
          return (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir WhatsApp ${numero}`}
              title={numero}
              className="inline-flex items-center gap-1.5 text-fg-secondary hover:text-text-link hover:underline"
            >
              <MessageCircle className="size-4 shrink-0 @min-[978px]:hidden" aria-hidden />
              <span className="hidden @min-[978px]:inline">{numero}</span>
            </a>
          );
        },
      },
    ];

    if (mostrarConsultor) {
      cols.push({
        id: "consultor",
        // O nome cai para só as iniciais quando a tabela estreita (1.220 px);
        // com poucos consultores o círculo basta e o nome fica na dica.
        header: () => <span className="@max-[1219px]:sr-only">Consultor</span>,
        meta: meta({ col: "w-12 @min-[1220px]:w-[120px]" }),
        cell: ({ row }) => {
          const nome = row.original.consultorNome;
          return (
            <span className="flex min-w-0 items-center gap-1.5" title={nome ?? "Sem dono"}>
              <ConsultorAvatar nome={nome} className="size-5" dica={false} />
              <span
                className={cn(
                  "hidden truncate @min-[1220px]:inline",
                  !nome && "text-fg-tertiary",
                )}
              >
                {nome ? nomeCurto(nome, 10) : "Sem dono"}
              </span>
            </span>
          );
        },
      });
    }

    cols.push(
      {
        id: "origem",
        header: "Origem",
        meta: meta({
          col: "hidden w-[98px] @min-[1076px]:table-column",
          celula: "hidden @min-[1076px]:table-cell",
          ordem: "origem",
        }),
        cell: ({ row }) => (
          <span className="text-fg-secondary" title={row.original.origem ?? undefined}>
            {row.original.origem}
          </span>
        ),
      },
      {
        id: "ultimoContato",
        header: "Últ. contato",
        meta: meta({ col: "w-[132px]", ordem: "ultimo_contato" }),
        cell: ({ row }) => {
          const lead = row.original;
          const encerrado = statuses.find((s) => s.key === lead.status)?.eTerminal ?? false;
          const atraso = atrasoDoLead(lead, { encerrado });
          const texto = lead.ultimoContato ? tempoRelativo(lead.ultimoContato) : "sem contato";
          // Atraso muda só esta célula: ponto e texto em vermelho; a dica diz o motivo.
          const conteudo = (
            <span
              className={cn(
                "inline-flex items-center gap-1.5",
                atraso
                  ? "text-danger-fg"
                  : lead.ultimoContato
                    ? "text-fg-secondary"
                    : "text-fg-tertiary",
              )}
              suppressHydrationWarning
            >
              {atraso && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-danger" />}
              {texto}
            </span>
          );
          return atraso ? <Dica texto={atraso.motivo}>{conteudo}</Dica> : conteudo;
        },
      },
      {
        id: "criado",
        header: "Criado",
        meta: meta({
          col: "hidden w-[84px] @min-[1160px]:table-column",
          celula: "hidden @min-[1160px]:table-cell",
          ordem: "criado_em",
        }),
        cell: ({ row }) => (
          <span
            className="text-fg-secondary"
            title={formatDateTimeBr(row.original.createdAt)}
            suppressHydrationWarning
          >
            {tempoRelativo(row.original.createdAt, { compacto: true })}
          </span>
        ),
      },
    );
    return cols;
  }, [mostrarConsultor, statuses]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => r.id,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
    enableRowSelection: true,
    manualPagination: true,
    pageCount: totalPages,
  });

  const linhas = table.getRowModel().rows;
  const paginacao = (
    <>
      <span className="tabular-nums">{faixaDaPagina(page, pageSize, total)}</span>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Página anterior"
          disabled={page <= 1}
          onClick={() => irParaPagina(page - 1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span className="px-1 tabular-nums">
          {page} / {totalPages}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Próxima página"
          disabled={page >= totalPages}
          onClick={() => irParaPagina(page + 1)}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </>
  );

  return (
    <>
      <LeadFilters
        visao="lista"
        consultores={consultores}
        sources={sources}
        perfil={perfil}
        userId={userId}
      />

      <MobileLeadCards
        rows={data}
        filtrado={filtrado}
        onLimparFiltros={limparTudo}
        emptyAction={
          podeCriar ? (
            <Button nativeButton={false} render={<Link href="/leads/novo">Novo lead</Link>} />
          ) : undefined
        }
      />
      <TableFooter className="md:hidden">{paginacao}</TableFooter>

      {/* A largura que decide as colunas é a da tabela: o container query vem
          de fora da borda, que come 2 px da área medida. */}
      <div className="@container hidden md:block">
        <div className="overflow-hidden rounded-xl border border-line bg-card">
          <Table
            className="min-w-[890px] table-fixed"
            containerClassName="rounded-none border-0"
          >
            <colgroup>
              {table.getVisibleLeafColumns().map((c) => (
                <col key={c.id} className={(c.columnDef.meta as MetaColuna | undefined)?.col} />
              ))}
            </colgroup>
            <THead>
              {table.getHeaderGroups().map((hg) => (
                <Tr key={hg.id} className="h-8 hover:bg-transparent">
                  {hg.headers.map((h) => {
                    const m = (h.column.columnDef.meta ?? {}) as MetaColuna;
                    const ativa = m.ordem && ordenacao.sortBy === m.ordem;
                    return (
                      <Th
                        key={h.id}
                        numeric={m.numerico}
                        className={m.celula}
                        aria-sort={
                          ativa ? (ordenacao.sortDir === "asc" ? "ascending" : "descending") : undefined
                        }
                      >
                        {m.ordem ? (
                          <button
                            type="button"
                            onClick={() => ordenar(m.ordem!)}
                            className={cn(
                              "group/th inline-flex items-center rounded-sm align-middle uppercase outline-none hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-ring/60",
                              ativa && "text-fg-primary",
                              m.numerico && "flex-row-reverse",
                            )}
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {/* A seta vive no respiro da célula: não empurra o título. */}
                            {ordenacao.sortDir === "asc" && ativa ? (
                              <ArrowUp className={cn("size-3", m.numerico ? "mr-1" : "ml-1 -mr-4")} aria-hidden />
                            ) : (
                              <ArrowDown
                                className={cn(
                                  "size-3",
                                  m.numerico ? "mr-1" : "ml-1 -mr-4",
                                  !ativa && "opacity-0 group-hover/th:opacity-60",
                                )}
                                aria-hidden
                              />
                            )}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </Th>
                    );
                  })}
                </Tr>
              ))}
            </THead>
            <TBody>
              {linhas.length === 0 ? (
                <Tr className="hover:bg-transparent">
                  <Td colSpan={columns.length} className="h-30 max-w-none text-center whitespace-normal">
                    <p className="text-sm text-fg-secondary">
                      {filtrado ? "Nenhum lead com estes filtros." : "Nenhum lead ainda."}
                    </p>
                    <div className="pt-2">
                      {filtrado ? (
                        <Button variant="outline" size="sm" onClick={limparTudo}>
                          Limpar filtros
                        </Button>
                      ) : (
                        podeCriar && (
                          <Button
                            variant="outline"
                            size="sm"
                            nativeButton={false}
                            render={<Link href="/leads/novo">Novo lead</Link>}
                          />
                        )
                      )}
                    </div>
                  </Td>
                </Tr>
              ) : (
                linhas.map((row) => (
                  <Tr
                    key={row.id}
                    clickable
                    selected={row.getIsSelected()}
                    onClick={(e) => abrirFicha(e, row.original.id)}
                    className="group/row"
                  >
                    {row.getVisibleCells().map((cell) => {
                      const m = (cell.column.columnDef.meta ?? {}) as MetaColuna;
                      return (
                        <Td
                          key={cell.id}
                          numeric={m.numerico}
                          className={cn(
                            cell.column.id === "nome" && "relative",
                            m.celula,
                          )}
                          onClick={
                            cell.column.id === "select" ? (e) => e.stopPropagation() : undefined
                          }
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </Td>
                      );
                    })}
                  </Tr>
                ))
              )}
            </TBody>
          </Table>
          <TableFooter className="border-t border-line-subtle">{paginacao}</TableFooter>
        </div>
      </div>

      {selectedLeads.length > 0 && (
        <LeadBulkActions
          selectedLeads={selectedLeads}
          consultores={consultores}
          perfil={perfil}
          onDone={() => {
            setRowSelection({});
            startTransition(() => router.refresh());
          }}
          onClear={() => setRowSelection({})}
        />
      )}
    </>
  );
}
