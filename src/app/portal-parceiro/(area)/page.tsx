import { eq } from "drizzle-orm";
import { Calculator, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { parceiros } from "../../../../db/schema";
import { CartaoContato } from "@/components/portal-parceiro/contato";
import { EtapaBadge } from "@/components/portal-parceiro/etapa";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { contatoRelacionamento } from "@/lib/portal-parceiro/contato";
import { contratoVigente } from "@/lib/portal-parceiro/contrato/servico";
import { listarIndicacoes, resumoDoParceiro } from "@/lib/portal-parceiro/indicacoes";
import { exigirParceiroComContrato } from "@/lib/portal-parceiro/acesso";
import { exigirParceiro } from "@/lib/portal-parceiro/sessao";
import { podeSimular } from "@/lib/portal-parceiro/simulacoes";
import { cn } from "@/lib/utils";

import { jaViuBoasVindas } from "./boas-vindas/dados";

export const dynamic = "force-dynamic";

export default async function InicioPage() {
  // Primeiro acesso: as boas-vindas vêm antes de tudo, inclusive do contrato (que
  // é o primeiro passo delas). Só o Início desvia: quem chega pelo link do
  // contrato segue direto para a assinatura.
  const { parceiroId } = await exigirParceiro("/portal-parceiro/");
  if (!(await jaViuBoasVindas(parceiroId))) redirect("/portal-parceiro/boas-vindas");
  const sessao = await exigirParceiroComContrato("/portal-parceiro/");
  const [resumo, indicacoes, contrato, contato, [cad]] = await Promise.all([
    resumoDoParceiro(sessao.parceiroId),
    listarIndicacoes(sessao.parceiroId),
    contratoVigente(sessao.parceiroId),
    contatoRelacionamento().catch(() => null),
    db
      .select({ pixChave: parceiros.pixChave })
      .from(parceiros)
      .where(eq(parceiros.id, sessao.parceiroId))
      .limit(1),
  ]);
  const semPix = !cad?.pixChave;
  const aguardandoCredios = contrato?.status === "assinado_parceiro";

  const cards = [
    { label: "Indicações", valor: String(resumo.total) },
    { label: "Em andamento", valor: String(resumo.emAndamento) },
    { label: "Concluídas", valor: String(resumo.liberadas) },
    { label: "Comissão a receber", valor: formatBrlFromCents(resumo.aReceberCentavos) },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">
            Olá, {sessao.nome.split(/\s+/)[0]}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Acompanhe suas indicações e comissões.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {podeSimular(sessao) && (
            <Link
              href="/portal-parceiro/simulacoes"
              className={cn(buttonVariants({ variant: "outline", className: "gap-1.5" }))}
            >
              <Calculator className="size-4" aria-hidden /> Simular
            </Link>
          )}
          {/* Sem indicação ainda, o botão está no cartão de baixo, com o passo a passo. */}
          {indicacoes.length > 0 && (
            <Link
              href="/portal-parceiro/clientes/novo"
              className={cn(buttonVariants({ className: "gap-1.5" }))}
            >
              <Plus className="size-4" aria-hidden /> Indicar cliente
            </Link>
          )}
        </div>
      </div>

      {(semPix || aguardandoCredios) && (
        <div className="space-y-2">
          {semPix && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-sm">
              <p>
                <span className="font-medium">Cadastre a sua chave PIX.</span> É para ela que
                transferimos as suas comissões.
              </p>
              <Link
                href="/portal-parceiro/perfil#pagamento"
                className={cn(buttonVariants({ size: "sm", variant: "outline", className: "h-11 sm:h-8" }))}
              >
                Cadastrar chave PIX
              </Link>
            </div>
          )}
          {aguardandoCredios && (
            <div className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
              Seu contrato está assinado e aguarda a assinatura da Credios. Você já pode
              indicar normalmente. A via final chega por e-mail assim que for concluída.
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label}>
            <CardContent>
              {/* text-xl no celular: "R$ 12.345,67" não estoura o card de meia largura */}
              <p className="text-xl font-semibold tabular-nums sm:text-2xl">{c.valor}</p>
              <p className="text-xs text-muted-foreground">{c.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Últimas indicações</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {indicacoes.length === 0 ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">Você ainda não indicou nenhum cliente. Funciona assim:</p>
              <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>Você indica o cliente com nome, WhatsApp e o valor que ele procura.</li>
                <li>Nossa equipe fala com ele em até 1 dia útil.</li>
                <li>Você acompanha cada etapa aqui e recebe a comissão quando a operação é concluída.</li>
              </ol>
              <Link href="/portal-parceiro/clientes/novo" className={cn(buttonVariants({ className: "gap-1.5" }))}>
                <Plus className="size-4" aria-hidden /> Indicar meu primeiro cliente
              </Link>
            </div>
          ) : (
            <>
              <ul className="-mx-2 divide-y">
                {indicacoes.slice(0, 5).map((i) => (
                  <li key={i.id}>
                    {/* A linha inteira é o link — alvo de toque maior que só o nome. */}
                    <Link
                      href={`/portal-parceiro/clientes/${i.id}`}
                      className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2.5 text-sm hover:bg-muted/50"
                    >
                      <span className="min-w-0 flex-1 font-medium break-words">{i.nome}</span>
                      <EtapaBadge etapa={i.etapa} produto={i.produto} />
                    </Link>
                  </li>
                ))}
              </ul>
              {indicacoes.length > 5 && (
                <Link
                  href="/portal-parceiro/clientes"
                  className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm text-primary hover:underline"
                >
                  Ver todos os {indicacoes.length} clientes <ChevronRight className="size-4" />
                </Link>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <CartaoContato contato={contato} compacto />
    </>
  );
}
