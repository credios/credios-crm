import Link from "next/link";

import { IndicacaoForm } from "@/components/portal-parceiro/indicacao-form";
import { exigirParceiroComContrato } from "@/lib/portal-parceiro/acesso";
import { simulacaoParaIndicar } from "@/lib/portal-parceiro/simulacoes";
import { PRODUTO_LABEL, PRODUTOS_ATIVOS, type Produto } from "@/lib/produtos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Indicar cliente" };

type Props = { searchParams: Promise<{ simulacao?: string | string[] }> };

export default async function NovaIndicacaoPage({ searchParams }: Props) {
  const sessao = await exigirParceiroComContrato("/portal-parceiro/clientes/novo");
  // Só produtos que têm formulário próprio E estão liberados (habilitados e no contrato).
  const produtos = PRODUTOS_ATIVOS.filter((p) => sessao.produtosLiberados.includes(p));

  // Vindo de "Cadastrar este cliente" numa simulação: já chega preenchido.
  const { simulacao } = await searchParams;
  const sim = typeof simulacao === "string" ? await simulacaoParaIndicar(sessao.parceiroId, simulacao) : null;
  // Simular vem antes do contrato; cadastrar, não. Sem isto, o formulário abriria em outro produto.
  const semContrato = sim && !produtos.some((p) => p === sim.produto) ? (sim.produto as Produto) : null;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Indicar cliente</h1>
      {semContrato ? (
        <div className="space-y-3 rounded-xl border bg-card p-4 text-sm">
          <p>
            Para cadastrar este cliente, falta assinar o contrato que inclui{" "}
            {PRODUTO_LABEL[semContrato].toLowerCase()}. A simulação continua salva em Simular.
          </p>
          <Link
            href="/portal-parceiro/contrato"
            prefetch={false}
            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
          >
            Ver o contrato
          </Link>
        </div>
      ) : produtos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Seu cadastro ainda não tem produtos habilitados. Para liberar, escreva para parceiros@credios.com.br.
        </p>
      ) : (
        <>
          {sim ? (
            <p role="status" className="text-sm text-muted-foreground">
              Trouxemos os dados da simulação {simulacao}. Confira e complete o que falta.
            </p>
          ) : (
            simulacao && (
              <p role="status" className="text-sm text-muted-foreground">
                Não encontramos esta simulação. Preencha os dados do cliente.
              </p>
            )
          )}
          <IndicacaoForm produtos={produtos} inicial={sim ?? undefined} />
        </>
      )}
    </>
  );
}
