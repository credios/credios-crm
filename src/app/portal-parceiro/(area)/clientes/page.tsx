import { Plus } from "lucide-react";
import Link from "next/link";

import { EtapaBadge } from "@/components/portal-parceiro/etapa";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { listarIndicacoes } from "@/lib/portal-parceiro/indicacoes";
import { exigirParceiroComContrato } from "@/lib/portal-parceiro/acesso";
import { PRODUTO_LABEL, type Produto } from "@/lib/produtos";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meus clientes" };

type Props = { searchParams: Promise<{ q?: string | string[] }> };

const fmtData = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export default async function ClientesPage({ searchParams }: Props) {
  const sessao = await exigirParceiroComContrato("/portal-parceiro/clientes");
  // ?q=a&q=b chega como array — antes virava TypeError (500) no .trim().
  const { q: qBruto } = await searchParams;
  const q = (Array.isArray(qBruto) ? qBruto[0] : qBruto)?.slice(0, 100);
  const indicacoes = await listarIndicacoes(sessao.parceiroId, { q });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">Meus clientes</h1>
        <Link
          href="/portal-parceiro/clientes/novo"
          className={cn(buttonVariants({ className: "gap-1.5" }))}
        >
          <Plus className="size-4" /> Indicar cliente
        </Link>
      </div>

      <form className="flex max-w-sm items-center gap-3" role="search">
        <Input
          type="search"
          name="q"
          enterKeyHint="search"
          defaultValue={q ?? ""}
          placeholder="Buscar por nome"
          aria-label="Buscar por nome"
        />
        {q && (
          <Link
            href="/portal-parceiro/clientes"
            className="inline-flex min-h-11 shrink-0 items-center text-sm text-primary hover:underline"
          >
            Limpar busca
          </Link>
        )}
      </form>

      <Card>
        <CardContent>
          {indicacoes.length === 0 ? (
            <p className="text-sm break-words text-muted-foreground">
              {q
                ? `Nenhum cliente encontrado para “${q}”.`
                : "Você ainda não indicou nenhum cliente. Quando indicar, ele aparece aqui com a etapa em que está."}
            </p>
          ) : (
            <ul className="divide-y">
              {indicacoes.map((i) => (
                <li key={i.id}>
                  {/* A linha inteira é o link: alvo de toque maior que só o nome. */}
                  <Link
                    href={`/portal-parceiro/clientes/${i.id}`}
                    className="-mx-2 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 rounded-md px-2 py-3 text-sm hover:bg-muted/50"
                  >
                    <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                      <p className="font-medium break-words">{i.nome}</p>
                      <p className="text-xs text-muted-foreground">
                        {PRODUTO_LABEL[i.produto as Produto] ?? i.produto} · indicado em{" "}
                        {fmtData.format(i.criadoEm)}
                      </p>
                    </div>
                    <span className="flex-1 tabular-nums text-muted-foreground sm:flex-none">
                      {i.valorCreditoCentavos != null
                        ? formatBrlFromCents(i.valorCreditoCentavos)
                        : "Valor não informado"}
                    </span>
                    <EtapaBadge etapa={i.etapa} produto={i.produto} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
