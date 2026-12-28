import { CheckCircle2 } from "lucide-react";
import Link from "next/link";

import { ContratoAssinar, RepresentanteForm } from "@/components/portal-parceiro/contrato-assinar";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { coberturaDoContrato } from "@/lib/portal-parceiro/contrato/modelo";
import {
  contratosDoParceiro,
  garantirContratoPendente,
  situacaoContratual,
  type ContratoPendente,
} from "@/lib/portal-parceiro/contrato/servico";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";
import { exigirParceiro } from "@/lib/portal-parceiro/sessao";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Contrato" };

type Props = { searchParams: Promise<{ assinado?: string }> };

const fmtData = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

export default async function ContratoPage({ searchParams }: Props) {
  const sessao = await exigirParceiro("/portal-parceiro/contrato");
  const situacao = await situacaoContratual(sessao.parceiroId, sessao.produtosHabilitados);
  // Bloqueado = nenhum produto liberado. Produto novo sem contrato (ou nova
  // versão emitida pela Credios) pede assinatura, mas não tira o que já vale.
  const bloqueado = situacao.liberados.length === 0;
  const precisaGerar = bloqueado || situacao.faltando.length > 0;

  let pendente: ContratoPendente | null = null;
  if (precisaGerar || situacao.pendente) {
    pendente = await garantirContratoPendente(sessao.parceiroId, { criar: precisaGerar });
    if (!pendente.ok && !pendente.nenhum) {
      return (
        <>
          <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">
            Contrato de parceria
          </h1>
          {pendente.faltaRepresentante ? (
            <>
              <p className="max-w-xl text-sm text-muted-foreground">
                Seu cadastro é de pessoa jurídica. Antes de gerar o contrato, informe quem assina
                pela empresa.
              </p>
              <RepresentanteForm nomeSugerido={sessao.nome} />
            </>
          ) : (
            <p className="max-w-xl text-sm text-muted-foreground">
              {pendente.erro} Se precisar de ajuda, fale com o seu contato aqui embaixo.
            </p>
          )}
        </>
      );
    }
  }

  const { assinado } = await searchParams;
  const contratos = (await contratosDoParceiro(sessao.parceiroId)).filter(
    (c) => c.status === "assinado_parceiro" || c.status === "concluido",
  );

  const assinatura = pendente?.ok ? (
    <>
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">
          {situacao.vigente ? "Assine a nova versão do contrato" : "Assine seu contrato de parceria"}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          {!situacao.vigente
            ? "Leia o contrato com calma. O resumo no começo traz os pontos principais. Para assinar, você confirma um código enviado ao seu e-mail. Depois disso já pode indicar clientes."
            : situacao.faltando.length > 0
              ? `Sua parceria passou a incluir ${listaDeProdutos(situacao.faltando)}, que o contrato atual não cobre. Leia a versão nova abaixo e assine para indicar ${situacao.faltando.length > 1 ? "esses produtos" : "esse produto"}.${situacao.liberados.length > 0 ? ` Enquanto isso, ${listaDeProdutos(situacao.liberados)} continua liberado.` : ""}`
              : "A Credios emitiu uma nova versão do seu contrato. Leia e assine; até lá, o contrato atual continua valendo."}
        </p>
        <a
          href={`/api/portal-parceiro/contrato/${pendente.id}/pdf`}
          className="mt-2 inline-flex min-h-11 items-center text-sm text-primary hover:underline sm:min-h-0"
        >
          Baixar o contrato em PDF para ler depois
        </a>
      </div>
      {/* Texto gerado pelo próprio sistema a partir do modelo; os dados do
          parceiro entram escapados (mescla.ts). Página inteira, sem rolagem
          interna: a barra de assinatura fica presa embaixo. */}
      <article
        data-contrato-pendente
        className="rounded-xl border bg-card p-5 text-sm leading-relaxed sm:p-8 [&_h1]:mb-5 [&_h1]:text-lg [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:font-semibold [&_p]:mb-3"
        dangerouslySetInnerHTML={{ __html: pendente.corpoHtml }}
      />
      <p className="text-xs text-muted-foreground">
        Código de verificação do documento: {pendente.codigo}
      </p>
      <ContratoAssinar
        contratoId={pendente.id}
        email={sessao.email}
        jaVerificado={pendente.otpVerificado}
      />
    </>
  ) : null;

  // Sem contrato nenhum: só a assinatura, como antes.
  if (assinatura && bloqueado) return assinatura;

  return (
    <>
      {assinado === "1" && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-success-border bg-success-bg p-5">
          <CheckCircle2 className="size-8 shrink-0 text-success-fg" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Contrato assinado. Seu acesso está liberado.</p>
            <p className="text-sm text-muted-foreground">
              A Credios assina em seguida e você recebe a via final por e-mail.
            </p>
          </div>
          <Link href="/portal-parceiro/clientes/novo" className={cn(buttonVariants({}))}>
            Indicar um cliente
          </Link>
        </div>
      )}
      {assinatura}
      {!assinatura && (
        <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">
          Contrato de parceria
        </h1>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {assinatura ? "Contratos assinados" : "Seus contratos"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {contratos.map((c, i) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm">
                <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                  <p className="font-medium">
                    {c.status === "concluido"
                      ? "Assinado pelas duas partes"
                      : "Assinado por você, aguardando a assinatura da Credios"}
                    {i === 0 ? "" : " · substituído por versão mais nova"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Cobre {listaDeProdutos(coberturaDoContrato(c))} · Código {c.codigoVerificacao}
                    {c.assinadoEm ? ` · assinado em ${fmtData.format(c.assinadoEm)}` : ""}
                  </p>
                </div>
                <a
                  href={`/api/portal-parceiro/contrato/${c.id}/pdf`}
                  className="inline-flex min-h-11 items-center text-primary hover:underline sm:min-h-0"
                >
                  {c.status === "concluido" ? "Baixar via final (PDF)" : "Baixar o contrato (PDF)"}
                </a>
              </li>
            ))}
          </ul>
          {contratos.some((c) => c.status !== "concluido") && (
            <p className="mt-3 text-xs text-muted-foreground">
              A via final, com as duas assinaturas e o registro de cada etapa, fica disponível aqui
              e chega por e-mail assim que a Credios assinar.
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
