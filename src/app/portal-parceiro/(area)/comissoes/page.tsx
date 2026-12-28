import { eq } from "drizzle-orm";
import { ChevronDown } from "lucide-react";
import Link from "next/link";

import { parceiros } from "../../../../../db/schema";
import { EnviarNotaFiscal } from "@/components/portal-parceiro/nota-fiscal";
import { ComoRecebe } from "@/components/portal-parceiro/remuneracao";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { pctDaComissao } from "@/lib/parceiros/comissao-regras";
import { COMISSAO_STATUS_LABEL, type ComissaoStatus } from "@/lib/parceiros/constants";
import { listarComissoes, resumoDoParceiro } from "@/lib/portal-parceiro/indicacoes";
import { exigirParceiroComContrato } from "@/lib/portal-parceiro/acesso";
import { cn } from "@/lib/utils";

import { remuneracaoDoParceiro } from "../boas-vindas/dados";

export const dynamic = "force-dynamic";
export const metadata = { title: "Comissões" };

function dataBr(iso: string | null): string | null {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

export default async function ComissoesPage() {
  const sessao = await exigirParceiroComContrato("/portal-parceiro/comissoes");
  const [comissoes, resumo, remuneracao, [cad]] = await Promise.all([
    listarComissoes(sessao.parceiroId),
    resumoDoParceiro(sessao.parceiroId),
    remuneracaoDoParceiro(sessao.parceiroId, sessao.produtosHabilitados),
    db
      .select({ pixChave: parceiros.pixChave, cpfCnpj: parceiros.cpfCnpj })
      .from(parceiros)
      .where(eq(parceiros.id, sessao.parceiroId))
      .limit(1),
  ]);
  // Nota fiscal só existe pra pessoa jurídica (o contrato só exige de PJ).
  const pj = limparDocumento(cad?.cpfCnpj).length === 14;
  const semPix = !cad?.pixChave;

  return (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">Comissões</h1>

      {semPix && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-sm">
          <p>
            <span className="font-medium">Cadastre a sua chave PIX.</span> Sem ela não
            conseguimos transferir as suas comissões.
          </p>
          <Link
            href="/portal-parceiro/perfil#pagamento"
            className={cn(buttonVariants({ size: "sm", variant: "outline", className: "h-11 sm:h-8" }))}
          >
            Cadastrar chave PIX
          </Link>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Card>
          <CardContent>
            <p className="text-xl font-semibold tabular-nums sm:text-2xl">{formatBrlFromCents(resumo.aReceberCentavos)}</p>
            <p className="text-xs text-muted-foreground">A receber (previstas e a pagar)</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-xl font-semibold tabular-nums sm:text-2xl">{formatBrlFromCents(resumo.recebidoCentavos)}</p>
            <p className="text-xs text-muted-foreground">Recebido</p>
          </CardContent>
        </Card>
      </div>

      <dl className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
        <div><dt className="inline font-medium text-foreground">Prevista:</dt> <dd className="inline">registrada; o valor está em conferência.</dd></div>
        <div><dt className="inline font-medium text-foreground">A pagar:</dt> <dd className="inline">confirmada, aguardando a data de pagamento.</dd></div>
        <div><dt className="inline font-medium text-foreground">Paga:</dt> <dd className="inline">transferida para sua chave PIX, com comprovante.</dd></div>
      </dl>

      <Card>
        <CardContent>
          {comissoes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma comissão registrada ainda. Ela aparece aqui quando a operação de um
              cliente seu é concluída.
              {pj && " É por aqui que você envia a nota fiscal de cada uma."}
            </p>
          ) : (
            <ul className="divide-y">
              {comissoes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium break-words">{c.clienteNome ?? c.descricao ?? "Comissão"}</p>
                    {c.baseCentavos != null && c.percentualBps != null && (
                      <p className="text-xs text-muted-foreground">
                        {pctDaComissao(c.percentualBps)} sobre {formatBrlFromCents(c.baseCentavos)}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {COMISSAO_STATUS_LABEL[c.status as ComissaoStatus] ?? c.status}
                      {c.pagoEm ? ` em ${dataBr(c.pagoEm)}` : ""}
                      {!c.pagoEm && c.vencimento ? ` · pagamento previsto até ${dataBr(c.vencimento)}` : ""}
                    </p>
                    <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
                      {c.temComprovante && (
                        <a href={`/api/portal-parceiro/comissoes/${c.id}/arquivo?tipo=comprovante`} className="inline-flex min-h-11 items-center text-primary hover:underline sm:min-h-6">
                          Comprovante de pagamento
                        </a>
                      )}
                      {c.temNota && (
                        <a href={`/api/portal-parceiro/comissoes/${c.id}/arquivo?tipo=nota`} className="inline-flex min-h-11 items-center text-primary hover:underline sm:min-h-6">
                          Nota fiscal enviada
                        </a>
                      )}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatBrlFromCents(c.valorCentavos)}</span>
                  {pj && (c.status === "prevista" || c.status === "a_pagar") && (
                    <EnviarNotaFiscal comissaoId={c.id} jaTem={c.temNota} />
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {remuneracao.length > 0 && (
        <details className="group rounded-xl border bg-card">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-5 py-3 text-sm font-medium hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
            Como a sua comissão é calculada
            <ChevronDown
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="px-5 pb-5">
            <ComoRecebe remuneracao={remuneracao} pj={pj} />
          </div>
        </details>
      )}
    </>
  );
}
