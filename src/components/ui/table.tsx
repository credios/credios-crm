import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Tabela do CRM (plano de design, 5.7). Contêiner com borda e raio, cabeçalho
 * em marfim com rótulo de 11 px, linha de altura `--row-h` (densidade), uma
 * linha por célula. Número e R$ vão à direita (`Td numeric`).
 *
 *   <Table>
 *     <THead><Tr><Th>Nome</Th><Th numeric>Valor</Th></Tr></THead>
 *     <TBody><Tr href="/leads/1"><Td>Maria</Td><Td numeric>R$ 500 mil</Td></Tr></TBody>
 *   </Table>
 */
function Table({
  className,
  containerClassName,
  ...props
}: React.ComponentProps<"table"> & { containerClassName?: string }) {
  return (
    <div
      data-slot="table-container"
      className={cn(
        "relative w-full overflow-x-auto rounded-xl border border-line bg-card",
        containerClassName
      )}
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom border-collapse text-sm", className)}
        {...props}
      />
    </div>
  )
}

function THead({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("sticky top-0 z-10 bg-sunken", className)}
      {...props}
    />
  )
}

function TBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return <tbody data-slot="table-body" className={cn(className)} {...props} />
}

function Tr({
  className,
  selected,
  clickable,
  ...props
}: React.ComponentProps<"tr"> & { selected?: boolean; clickable?: boolean }) {
  return (
    <tr
      data-slot="table-row"
      data-state={selected ? "selected" : undefined}
      className={cn(
        "h-(--row-h) border-b border-line-subtle last:border-b-0 transition-colors",
        "hover:bg-hover data-[state=selected]:bg-selected",
        clickable && "cursor-pointer",
        className
      )}
      {...props}
    />
  )
}

function Th({
  className,
  numeric,
  ...props
}: React.ComponentProps<"th"> & { numeric?: boolean }) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-8 border-b border-line px-3 text-2xs font-medium uppercase tracking-wider whitespace-nowrap text-fg-tertiary",
        numeric ? "text-right" : "text-left",
        className
      )}
      {...props}
    />
  )
}

function Td({
  className,
  numeric,
  ...props
}: React.ComponentProps<"td"> & { numeric?: boolean }) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        // Uma linha por célula: o que não cabe vira reticências (com title).
        "max-w-0 overflow-hidden px-3 py-0 text-ellipsis whitespace-nowrap",
        numeric && "text-right tabular-nums",
        className
      )}
      {...props}
    />
  )
}

/** Rodapé: contagem à esquerda, paginação à direita. */
function TableFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="table-footer"
      className={cn(
        "flex h-11 items-center justify-between gap-3 px-3 text-xs text-fg-tertiary",
        className
      )}
      {...props}
    />
  )
}

export { Table, THead, TBody, Tr, Th, Td, TableFooter }
