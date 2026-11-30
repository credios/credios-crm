"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { Toolbar } from "@/components/shared/toolbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableFooter, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateTimeBr } from "@/lib/formatters/date";

import { RECURSOS_DO_FILTRO, rotuloDaAcao, rotuloDoRecurso } from "./acoes-rotulo";

type AuditEntry = {
  id: string;
  acao: string;
  recursoTipo: string | null;
  recursoId: string | null;
  metadata: unknown;
  ip: string | null;
  userAgent: string | null;
  criadoEm: string;
  usuarioId: string | null;
  usuarioNome: string | null;
  usuarioEmail: string | null;
};

type Props = {
  consultores: { id: string; nome: string }[];
  initial: {
    data: AuditEntry[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
  };
};

export function AuditPageClient({ consultores, initial }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [acaoLocal, setAcaoLocal] = useState(params.get("acao") ?? "");

  // Busca por ação com espera de 300 ms antes de ir para a URL.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (acaoLocal) next.set("acao", acaoLocal);
      else next.delete("acao");
      next.delete("page");
      startTransition(() => router.replace(`${pathname}?${next.toString()}`));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acaoLocal]);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value && value !== "") next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    startTransition(() => router.replace(`${pathname}?${next.toString()}`));
  }

  function clearAll() {
    setAcaoLocal("");
    startTransition(() => router.replace(pathname));
  }

  function goPage(page: number) {
    const next = new URLSearchParams(params.toString());
    next.set("page", String(page));
    startTransition(() => router.push(`${pathname}?${next.toString()}`));
  }

  const hasFilters = ["usuarioId", "acao", "recursoTipo", "dataDe", "dataAte"].some(
    (k) => params.has(k),
  );

  const { data, pagination } = initial;

  return (
    <div>
      <Toolbar
        right={
          hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearAll}>
              <X className="size-4" /> Limpar filtros
            </Button>
          ) : undefined
        }
      >
        <div className="relative w-56">
          <Search
            aria-hidden
            className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-tertiary"
          />
          <Input
            value={acaoLocal}
            onChange={(e) => setAcaoLocal(e.currentTarget.value)}
            placeholder="Buscar ação"
            aria-label="Buscar ação"
            className="pl-8"
          />
        </div>
        <Select
          value={params.get("usuarioId") ?? "__all__"}
          onValueChange={(v) => setParam("usuarioId", v === "__all__" ? null : (v ?? null))}
        >
          <SelectTrigger aria-label="Usuário">
            <SelectValue>
              {(v: unknown) => {
                if (typeof v !== "string" || v === "__all__") return "Todos os usuários";
                return consultores.find((c) => c.id === v)?.nome ?? "Usuário";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Todos os usuários</SelectItem>
            {consultores.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.nome}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={params.get("recursoTipo") ?? "__all__"}
          onValueChange={(v) => setParam("recursoTipo", v === "__all__" ? null : (v ?? null))}
        >
          <SelectTrigger aria-label="Tipo de recurso">
            <SelectValue>
              {(v: unknown) =>
                typeof v === "string" && v !== "__all__" ? rotuloDoRecurso(v) : "Todos os recursos"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Todos os recursos</SelectItem>
            {RECURSOS_DO_FILTRO.map((r) => (
              <SelectItem key={r} value={r}>
                {rotuloDoRecurso(r)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1.5">
          <Input
            type="date"
            aria-label="De"
            className="w-36"
            value={params.get("dataDe") ?? ""}
            onChange={(e) => setParam("dataDe", e.currentTarget.value || null)}
          />
          <span className="text-xs text-fg-tertiary">até</span>
          <Input
            type="date"
            aria-label="Até"
            className="w-36"
            value={params.get("dataAte") ?? ""}
            onChange={(e) => setParam("dataAte", e.currentTarget.value || null)}
          />
        </div>
      </Toolbar>

      <Table>
        <THead>
          <Tr>
            <Th>Quando</Th>
            <Th>Usuário</Th>
            <Th>Ação</Th>
            <Th>Recurso</Th>
            <Th>Detalhes</Th>
            <Th>IP</Th>
          </Tr>
        </THead>
        <TBody>
          {data.length === 0 ? (
            <tr>
              <td colSpan={6}>
                <EmptyState
                  title="Nenhum evento encontrado"
                  description={
                    hasFilters
                      ? "Nenhum evento com estes filtros. Tente um período maior ou limpe os filtros."
                      : "Os eventos aparecem aqui assim que alguém usar o sistema."
                  }
                />
              </td>
            </tr>
          ) : (
            data.map((e) => (
              <Tr key={e.id} className="align-top">
                <Td className="min-w-36 py-2 text-fg-secondary">{formatDateTimeBr(e.criadoEm)}</Td>
                <Td className="min-w-40 py-2">
                  {e.usuarioNome ? (
                    <div>
                      <p className="text-sm text-fg-primary">{e.usuarioNome}</p>
                      <p className="text-xs text-fg-tertiary">{e.usuarioEmail}</p>
                    </div>
                  ) : (
                    <span className="text-xs text-fg-tertiary">Sistema</span>
                  )}
                </Td>
                <Td className="min-w-48 py-2" title={e.acao}>
                  {rotuloDaAcao(e.acao)}
                </Td>
                <Td className="min-w-36 py-2 text-xs">
                  {e.recursoTipo ? (
                    e.recursoTipo === "lead" && e.recursoId ? (
                      <Link
                        href={`/leads/${e.recursoId}`}
                        prefetch={false}
                        className="text-text-link hover:underline"
                      >
                        Abrir ficha
                      </Link>
                    ) : (
                      <span className="text-fg-secondary">{rotuloDoRecurso(e.recursoTipo)}</span>
                    )
                  ) : (
                    "—"
                  )}
                </Td>
                <Td className="max-w-[280px] overflow-visible py-2 text-xs whitespace-normal">
                  {e.metadata ? (
                    <details>
                      <summary className="cursor-pointer text-fg-secondary hover:text-fg-primary">
                        Ver detalhes
                      </summary>
                      <pre className="mt-1 break-all whitespace-pre-wrap rounded-md bg-muted p-2 text-xs">
                        {JSON.stringify(e.metadata, null, 2)}
                      </pre>
                    </details>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td className="min-w-28 py-2 text-xs text-fg-tertiary">{e.ip ?? "—"}</Td>
              </Tr>
            ))
          )}
        </TBody>
      </Table>

      <TableFooter>
        <p>
          {pagination.total} evento{pagination.total === 1 ? "" : "s"}
          {pagination.totalPages > 1 && (
            <>
              {" "}
              · página {pagination.page} de {pagination.totalPages}
            </>
          )}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={pagination.page <= 1}
            onClick={() => goPage(pagination.page - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => goPage(pagination.page + 1)}
          >
            Próxima
          </Button>
        </div>
      </TableFooter>
    </div>
  );
}
