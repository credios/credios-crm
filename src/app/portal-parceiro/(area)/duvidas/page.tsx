import Link from "next/link";

import { LogoCredios } from "@/components/portal-parceiro/cabecalho";
import { CartaoContato } from "@/components/portal-parceiro/contato";
import { DuvidasBusca } from "@/components/portal-parceiro/duvidas";
import { buttonVariants } from "@/components/ui/button";
import { lerConfigParceiros } from "@/lib/parceiros/atribuicao";
import { contatoRelacionamento } from "@/lib/portal-parceiro/contato";
import { gruposDeDuvidas } from "@/lib/portal-parceiro/duvidas";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";
import { condicoesCondominio } from "@/lib/simulador/config";
import { cn } from "@/lib/utils";

import { remuneracaoDoParceiro } from "../boas-vindas/dados";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Dúvidas frequentes",
  description: "Como funciona a parceria com a Credios, o crédito com garantia de imóvel e o crédito para condomínio.",
};

// Um endereço só, com e sem login (host.ts → PUBLICAS). Com sessão, o layout da
// área desenha o menu; sem ela, a página traz o próprio cabeçalho e nenhum
// percentual de comissão sai do servidor.
export default async function DuvidasPage() {
  const sessao = await getParceiroSessao();
  const [contato, remuneracao, cadastroPublico, condicoes] = await Promise.all([
    contatoRelacionamento().catch(() => null),
    sessao ? remuneracaoDoParceiro(sessao.parceiroId, sessao.produtosHabilitados) : null,
    sessao
      ? false
      : lerConfigParceiros()
          .then((c) => c.cadastroPublico)
          .catch(() => false),
    condicoesCondominio(),
  ]);

  const conteudo = (
    <>
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">Dúvidas frequentes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {sessao ? (
            <>
              Procure pela sua dúvida ou veja os{" "}
              <Link href="/portal-parceiro/boas-vindas" prefetch={false} className="text-primary hover:underline">
                primeiros passos
              </Link>
              .
            </>
          ) : (
            "Como funciona a parceria com a Credios e os produtos que você pode indicar."
          )}
        </p>
      </div>
      <DuvidasBusca grupos={gruposDeDuvidas({
          remuneracao,
          prazosCondominio: condicoes.prazos.map((p) => p.meses),
        })} />
      <section className="space-y-3">
        <h2 className="text-base font-semibold">Não achou o que procurava?</h2>
        <CartaoContato contato={contato} compacto parceiro={!!sessao} />
      </section>
    </>
  );
  if (sessao) return conteudo;

  return (
    <>
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/portal-parceiro/entrar" aria-label="Portal de Parceiros da Credios">
            <LogoCredios />
          </Link>
          <div className="flex items-center gap-2">
            {cadastroPublico && (
              <Link
                href="/portal-parceiro/cadastro"
                className={cn(buttonVariants({ variant: "outline", className: "px-4" }))}
              >
                Quero ser parceiro
              </Link>
            )}
            <Link
              href="/portal-parceiro/entrar"
              className={cn(buttonVariants({ className: "px-4" }))}
            >
              Entrar
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:py-8">{conteudo}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-8">
        <nav aria-label="Documentos" className="flex flex-wrap gap-x-5 text-xs text-muted-foreground">
          <Link
            href="/portal-parceiro/termos"
            className="inline-flex min-h-11 items-center hover:text-foreground hover:underline sm:min-h-8"
          >
            Termos de uso
          </Link>
          <Link
            href="/portal-parceiro/privacidade"
            className="inline-flex min-h-11 items-center hover:text-foreground hover:underline sm:min-h-8"
          >
            Aviso de privacidade
          </Link>
        </nav>
      </footer>
    </>
  );
}
