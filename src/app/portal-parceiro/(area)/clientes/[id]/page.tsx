import { ArrowLeft, CheckCircle2, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EtapaBadge, EtapaProgresso } from "@/components/portal-parceiro/etapa";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { buscarIndicacao, comissaoDaIndicacao } from "@/lib/portal-parceiro/indicacoes";
import { exigirParceiroComContrato } from "@/lib/portal-parceiro/acesso";
import { COMISSAO_STATUS_LABEL, type ComissaoStatus } from "@/lib/parceiros/constants";
import { metaDaEtapa } from "@/lib/portal-parceiro/status";
import { PRODUTO_LABEL, type Produto } from "@/lib/produtos";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Indicação" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ enviada?: string | string[] }>;
};

const fmtData = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

export default async function IndicacaoPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sessao = await exigirParceiroComContrato(
    /^[0-9a-f-]{36}$/i.test(id) ? `/portal-parceiro/clientes/${id}` : undefined,
  );
  const { enviada } = await searchParams;
  // id malformado ou de outro parceiro → 404 igual (não revela que existe).
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const [ind, comissao] = await Promise.all([
    buscarIndicacao(sessao.parceiroId, id),
    comissaoDaIndicacao(sessao.parceiroId, id),
  ]);
  if (!ind) notFound();

  const meta = metaDaEtapa(ind.etapa, ind.produto);
  const condominio = ind.produto === "CONDOMINIO";

  return (
    <>
      <Link href="/portal-parceiro/clientes" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground sm:min-h-0">
        <ArrowLeft className="size-4" /> Meus clientes
      </Link>

      {enviada && (
        <div
          role="status"
          className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-success-border bg-success-bg px-4 py-3 text-sm"
        >
          <p className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-fg" aria-hidden />
            <span>
              <span className="font-medium">Indicação enviada.</span> Nossa equipe fala com o
              cliente em até 1 dia útil. Você recebe um e-mail quando a operação entra em análise
              de crédito e quando sai o resultado.
            </span>
          </p>
          <Link
            href="/portal-parceiro/clientes/novo"
            className={cn(buttonVariants({ size: "sm", variant: "outline", className: "h-11 gap-1.5 sm:h-8" }))}
          >
            <Plus className="size-4" /> Indicar outro cliente
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] break-words">{ind.nome}</h1>
        <EtapaBadge etapa={ind.etapa} produto={ind.produto} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Andamento</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <EtapaProgresso etapa={ind.etapa} produto={ind.produto} />
          <p className="text-sm text-muted-foreground">{meta.descricao}</p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Operação</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[minmax(0,1fr)] text-sm sm:grid-cols-[max-content_minmax(0,1fr)] sm:gap-x-4 sm:gap-y-2 [&_dd]:mb-3 sm:[&_dd]:mb-0 [&_dd:last-child]:mb-0">
              <dt className="text-muted-foreground">Produto</dt>
              <dd>{PRODUTO_LABEL[ind.produto as Produto] ?? ind.produto}</dd>
              <dt className="text-muted-foreground">Crédito solicitado</dt>
              <dd>{ind.valorCreditoCentavos != null ? formatBrlFromCents(ind.valorCreditoCentavos) : "Não informado"}</dd>
              {ind.valorLiberadoCentavos != null && (
                <>
                  <dt className="text-muted-foreground">{condominio ? "Crédito contratado" : "Crédito liberado"}</dt>
                  <dd className="font-medium">{formatBrlFromCents(ind.valorLiberadoCentavos)}</dd>
                </>
              )}
              {comissao && (
                <>
                  <dt className="text-muted-foreground">Sua comissão</dt>
                  <dd>
                    <span className="font-medium">{formatBrlFromCents(comissao.valorCentavos)}</span>
                    {" · "}
                    {COMISSAO_STATUS_LABEL[comissao.status as ComissaoStatus] ?? comissao.status}
                    {" · "}
                    <Link href="/portal-parceiro/comissoes" className="text-primary hover:underline">
                      ver comissões
                    </Link>
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">Local</dt>
              <dd>{[ind.cidade, ind.estado].filter(Boolean).join("/") || "Não informado"}</dd>
              {ind.observacoes && (
                <>
                  <dt className="text-muted-foreground">Suas observações</dt>
                  <dd className="break-words whitespace-pre-wrap">{ind.observacoes}</dd>
                </>
              )}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Histórico</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {[...ind.historico].reverse().map((h, i) => (
                <li key={i} className="border-l-2 border-border pl-3">
                  <p className="text-sm font-medium">{metaDaEtapa(h.etapa, ind.produto).label}</p>
                  <p className="text-xs text-muted-foreground">{fmtData.format(h.em)}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
