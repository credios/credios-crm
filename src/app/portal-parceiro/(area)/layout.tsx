import Link from "next/link";

import { CabecalhoPortal } from "@/components/portal-parceiro/cabecalho";
import { whatsappUrl } from "@/lib/formatters/phone";
import { contatoDoParceiro } from "@/lib/portal-parceiro/contato";
import { CREDIOS } from "@/lib/portal-parceiro/contrato/modelo";
import { situacaoContratual } from "@/lib/portal-parceiro/contrato/servico";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";
import { podeSimularCondominio } from "@/lib/portal-parceiro/simulacoes";

// Área logada do parceiro. `exigirParceiro` também roda em cada página — o
// layout não é barreira suficiente sozinho (pode ser reaproveitado do cache).
export default async function AreaLayout({ children }: { children: React.ReactNode }) {
  // Sem sessão o layout não redireciona: a página faz isso levando o caminho
  // de volta (exigirParceiro(voltar)), para o login devolver a pessoa lá.
  const sessao = await getParceiroSessao();
  if (!sessao) return <>{children}</>;
  // Sem contrato assinado, o menu mostra só Contrato e Perfil: as outras abas
  // apenas redirecionavam pro contrato, sem dizer por quê.
  const [situacao, contato] = await Promise.all([
    situacaoContratual(sessao.parceiroId, sessao.produtosHabilitados),
    contatoDoParceiro(sessao.parceiroId).catch(() => null),
  ]);
  const wa = whatsappUrl(contato?.whatsapp);
  const contratoPendente = situacao.liberados.length === 0;
  // Nova versão a assinar que NÃO bloqueia (produto incluído ou reemissão):
  // aviso no topo de toda página, com o que continua liberado.
  const novaVersao =
    !contratoPendente && (situacao.faltando.length > 0 || situacao.pendente !== null);
  return (
    <>
      <CabecalhoPortal
        parceiroNome={sessao.parceiroNome}
        simular={podeSimularCondominio(sessao)}
        contratoPendente={contratoPendente}
      />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:py-8">
        {novaVersao && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warning-border bg-warning-bg px-4 py-3 text-sm"
          >
            <p className="min-w-0 flex-1">
              {situacao.faltando.length > 0
                ? `Há uma nova versão do contrato que inclui ${listaDeProdutos(situacao.faltando)}. Assine para indicar ${situacao.faltando.length > 1 ? "esses produtos" : "esse produto"} — o resto continua liberado.`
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
      <footer className="mx-auto max-w-5xl space-y-1 px-4 pb-8 text-xs text-muted-foreground">
        {contato && (
          <p>
            Seu contato na Credios: <strong className="text-foreground">{contato.nome}</strong>
            {wa && (
              <>
                {" "}
                ·{" "}
                <a
                  href={wa}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  chamar no WhatsApp
                </a>
              </>
            )}
          </p>
        )}
        <p>
          Dúvidas sobre o portal, uma indicação ou uma comissão? Escreva para{" "}
          <a href={`mailto:${CREDIOS.emailParcerias}`} className="text-primary hover:underline">
            {CREDIOS.emailParcerias}
          </a>
          .
        </p>
      </footer>
    </>
  );
}
