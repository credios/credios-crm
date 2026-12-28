import Link from "next/link";

import { CabecalhoPortal } from "@/components/portal-parceiro/cabecalho";
import { CartaoContato } from "@/components/portal-parceiro/contato";
import { contatoRelacionamento } from "@/lib/portal-parceiro/contato";
import { situacaoContratual } from "@/lib/portal-parceiro/contrato/servico";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";
import { podeSimular } from "@/lib/portal-parceiro/simulacoes";

const RODAPE = [
  { href: "/portal-parceiro/boas-vindas", texto: "Primeiros passos" },
  { href: "/portal-parceiro/duvidas", texto: "Dúvidas frequentes" },
  { href: "/portal-parceiro/termos", texto: "Termos de uso" },
  { href: "/portal-parceiro/privacidade", texto: "Aviso de privacidade" },
];

// Área logada do parceiro. `exigirParceiro` também roda em cada página — o
// layout não é barreira suficiente sozinho (pode ser reaproveitado do cache).
export default async function AreaLayout({ children }: { children: React.ReactNode }) {
  // Sem sessão o layout não redireciona: a página faz isso levando o caminho
  // de volta (exigirParceiro(voltar)), para o login devolver a pessoa lá.
  const sessao = await getParceiroSessao();
  if (!sessao) return <>{children}</>;
  // Sem contrato assinado, o menu mostra só o que já abre (Simular, Contrato,
  // Dúvidas e Perfil): as outras abas apenas redirecionavam pro contrato.
  const [situacao, contato] = await Promise.all([
    situacaoContratual(sessao.parceiroId, sessao.produtosHabilitados),
    contatoRelacionamento().catch(() => null),
  ]);
  const contratoPendente = situacao.liberados.length === 0;
  // Nova versão a assinar que NÃO bloqueia (produto incluído ou reemissão):
  // aviso no topo de toda página, com o que continua liberado. Na página do
  // contrato ele some: o texto para assinar já está ali.
  const novaVersao =
    !contratoPendente && (situacao.faltando.length > 0 || situacao.pendente !== null);
  return (
    <>
      <CabecalhoPortal
        parceiroNome={sessao.parceiroNome}
        simular={podeSimular(sessao)}
        contratoPendente={contratoPendente}
      />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:py-8">
        {novaVersao && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warning-border bg-warning-bg px-4 py-3 text-sm [main:has([data-contrato-pendente])>&]:hidden"
          >
            <p className="min-w-64 flex-1">
              {situacao.faltando.length > 0
                ? `Há uma nova versão do contrato que inclui ${listaDeProdutos(situacao.faltando)}. Assine para indicar ${situacao.faltando.length > 1 ? "esses produtos" : "esse produto"}. O resto continua liberado.`
                : "Há uma nova versão do seu contrato para assinar. Até lá, o contrato atual continua valendo."}
            </p>
            <Link
              href="/portal-parceiro/contrato"
              className="inline-flex min-h-11 items-center font-medium text-primary hover:underline sm:min-h-0"
            >
              Ver e assinar
            </Link>
          </div>
        )}
        {children}
      </main>
      <footer className="mx-auto max-w-5xl space-y-3 px-4 pb-8">
        {/* Some nas telas que já mostram o cartão de contato. */}
        <CartaoContato
          contato={contato}
          compacto
          className="[main:has([data-contato])+footer_&]:hidden"
        />
        <nav aria-label="Ajuda e documentos" className="flex flex-wrap gap-x-5 text-xs text-muted-foreground">
          {RODAPE.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              prefetch={false}
              className="inline-flex min-h-11 items-center hover:text-foreground hover:underline sm:min-h-8"
            >
              {l.texto}
            </Link>
          ))}
        </nav>
      </footer>
    </>
  );
}
