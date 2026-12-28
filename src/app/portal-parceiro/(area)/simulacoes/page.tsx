import { FileDown } from "lucide-react";
import Link from "next/link";

import { SimulacaoAbas } from "@/components/portal-parceiro/simulacao-abas";
import { SimulacaoCgi } from "@/components/portal-parceiro/simulacao-cgi";
import { SimulacaoCondominio } from "@/components/portal-parceiro/simulacao-condominio";
import { urlDoCadastro, urlDoPdf } from "@/components/portal-parceiro/simulacao-urls";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayYmdBrt } from "@/lib/datetime/brt";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { exigirParceiro } from "@/lib/portal-parceiro/sessao";
import { condicoesDoSimulador, listarSimulacoes, produtosSimulaveis } from "@/lib/portal-parceiro/simulacoes";
import { PRODUTO_LABEL, type Produto } from "@/lib/produtos";
import { getSimulacaoConfig } from "@/lib/simulador/config";
import { somaDiasYmd } from "@/lib/simulador/fundo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Simular" };

const fmtData = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

const SIMULACOES_NA_LISTA = 20;

async function Condominio() {
  const { condicoes, limites, validadeDias } = await condicoesDoSimulador();
  return (
    <SimulacaoCondominio
      condicoes={condicoes}
      limites={limites}
      validadeDias={validadeDias}
      validaAte={somaDiasYmd(todayYmdBrt(), validadeDias)}
    />
  );
}

// Só a sessão: simular vem antes do contrato. Cadastrar o cliente continua pedindo a assinatura.
export default async function SimulacoesPage() {
  const sessao = await exigirParceiro("/portal-parceiro/simulacoes");
  const produtos = produtosSimulaveis(sessao);

  if (produtos.length === 0) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Simular</h1>
        <p className="text-sm text-muted-foreground">
          Seu cadastro ainda não tem produtos habilitados. Para liberar, escreva para parceiros@credios.com.br.
        </p>
      </>
    );
  }

  const [simulacoes, abas] = await Promise.all([
    listarSimulacoes(sessao, SIMULACOES_NA_LISTA),
    Promise.all(
      produtos.map(async (produto) => ({
        produto,
        rotulo: produto === "CGI" ? "Garantia de imóvel" : "Condomínio",
        conteudo: produto === "CGI" ? <SimulacaoCgi config={await getSimulacaoConfig()} /> : <Condominio />,
      })),
    ),
  ]);

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Simular</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {produtos.length === 1 ? `${PRODUTO_LABEL[produtos[0]!]}. ` : ""}
          Veja as parcelas com as condições de hoje e gere o PDF para apresentar ao cliente.
        </p>
      </div>

      {sessao.produtosLiberados.length === 0 && (
        <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
          Você já pode simular. Para cadastrar clientes,{" "}
          <Link href="/portal-parceiro/contrato" prefetch={false} className="font-medium text-primary underline">
            assine o contrato de parceria
          </Link>
          .
        </p>
      )}

      <SimulacaoAbas abas={abas} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Simulações recentes</h2>
          </CardTitle>
          {simulacoes.length === SIMULACOES_NA_LISTA && (
            <p className="text-xs text-muted-foreground">As {SIMULACOES_NA_LISTA} últimas.</p>
          )}
        </CardHeader>
        <CardContent>
          {simulacoes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Suas simulações ficam aqui, com o PDF e o atalho para cadastrar o cliente.
            </p>
          ) : (
            <ul className="divide-y">
              {simulacoes.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="font-medium break-words">{s.nome}</p>
                    <p className="text-xs text-muted-foreground">
                      {PRODUTO_LABEL[s.produto as Produto]}, {formatBrlFromCents(s.valorCreditoCentavos)}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {s.codigo}, de {fmtData.format(s.criadoEm)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`${urlDoPdf(s.id)}?download=1`}
                      aria-label={`Baixar o PDF da simulação de ${s.nome}`}
                      className={cn(buttonVariants({ variant: "outline" }), "h-11 sm:h-8")}
                    >
                      <FileDown aria-hidden /> PDF
                    </a>
                    <Link
                      href={urlDoCadastro(s.codigo)}
                      prefetch={false}
                      className={cn(buttonVariants({ variant: "outline" }), "h-11 sm:h-8")}
                    >
                      Cadastrar este cliente
                      <span className="sr-only">: {s.nome}</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
