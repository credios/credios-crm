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
          className={buttonVariants({ className: "gap-1.5" })}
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
            className="shrink-0 text-sm text-primary hover:underline"
          >
            Limpar busca
          </Link>
        )}
      </form>

      <Card>
        <CardContent className="pt-5">
          {indicacoes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {q
                ? `Nenhum cliente encontrado para "${q}".`
                : "Você ainda não indicou nenhum cliente."}
            </p>
          ) : (
            <ul className="divide-y">
              {indicacoes.map((i) => (
                <li key={i.id}>
                  {/* A linha inteira é o link: alvo de toque maior que só o nome. */}
                  <Link
                    href={`/portal-parceiro/clientes/${i.id}`}
                    className="-mx-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md px-2 py-3 text-sm hover:bg-muted/50"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{i.nome}</p>
                      <p className="text-xs text-muted-foreground">
                        {PRODUTO_LABEL[i.produto as Produto] ?? i.produto} · indicado em{" "}
                        {fmtData.format(i.criadoEm)}
                      </p>
                    </div>
                    <span className="tabular-nums text-muted-foreground">
                      {i.valorCreditoCentavos != null
                        ? formatBrlFromCents(i.valorCreditoCentavos)
                        : "—"}
                    </span>
                    <EtapaBadge etapa={i.etapa} />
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
