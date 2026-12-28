import { Check } from "lucide-react";
import Link from "next/link";

import { BoasVindasVista } from "@/components/portal-parceiro/boas-vindas-vista";
import { CartaoContato } from "@/components/portal-parceiro/contato";
import { ComoRecebe } from "@/components/portal-parceiro/remuneracao";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { contatoRelacionamento } from "@/lib/portal-parceiro/contato";
import { exigirParceiro } from "@/lib/portal-parceiro/sessao";
import { cn } from "@/lib/utils";

import { passosDoParceiro, proximoPasso } from "./conteudo";
import { remuneracaoDoParceiro, situacaoDoParceiro } from "./dados";

export const dynamic = "force-dynamic";
export const metadata = { title: "Boas-vindas" };

// Aberta no primeiro acesso (o Início manda para cá) e, depois, pelo rodapé e
// pelas Dúvidas. Não exige contrato: assinar é o primeiro passo dela.
export default async function BoasVindasPage() {
  const sessao = await exigirParceiro("/portal-parceiro/boas-vindas");
  const [contato, situacao, remuneracao] = await Promise.all([
    contatoRelacionamento().catch(() => null),
    situacaoDoParceiro(sessao),
    remuneracaoDoParceiro(sessao.parceiroId, sessao.produtosHabilitados),
  ]);
  const passos = passosDoParceiro(situacao);
  const proximo = proximoPasso(passos);

  return (
    <>
      <BoasVindasVista />
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">
          Boas-vindas, {sessao.nome.trim().split(/\s+/)[0]}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Aqui você cadastra clientes, acompanha cada etapa e vê as suas comissões. Veja quem
          atende você e por onde começar.
        </p>
      </div>

      <CartaoContato contato={contato} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>{proximo ? "Próximos passos" : "Tudo pronto"}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="divide-y">
            {passos.map((p, i) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0">
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold",
                    p.feito
                      ? "border-success-border bg-success-bg text-success-fg"
                      : p === proximo
                        ? "border-primary bg-primary text-primary-foreground"
                        : "text-muted-foreground",
                  )}
                >
                  {p.feito ? <Check className="size-4" aria-hidden /> : <span aria-hidden>{i + 1}</span>}
                </span>
                <div className="min-w-48 flex-1 text-sm">
                  <p className="font-medium">
                    {p.titulo}
                    {p.feito && <span className="sr-only"> (feito)</span>}
                  </p>
                  <p className="text-muted-foreground">{p.descricao}</p>
                </div>
                {!p.bloqueado && (
                  <Link
                    href={p.href}
                    // Sem pré-carregamento: a página de contrato gera o documento.
                    prefetch={false}
                    className={cn(buttonVariants({
                      variant: p === proximo ? "default" : "outline",
                      className: "w-full sm:w-auto",
                    }))}
                  >
                    {p.acao}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {remuneracao.length > 0 && (
        <Card id="remuneracao" className="scroll-mt-28">
          <CardHeader>
            <CardTitle className="text-base">
              <h2>Como funciona a sua remuneração</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ComoRecebe remuneracao={remuneracao} pj={situacao.pj} />
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-muted-foreground">
        Ficou alguma dúvida? Veja as{" "}
        <Link href="/portal-parceiro/duvidas" prefetch={false} className="text-primary hover:underline">
          dúvidas frequentes
        </Link>
        . Esta página continua disponível no rodapé, em “Primeiros passos”.
      </p>
    </>
  );
}
