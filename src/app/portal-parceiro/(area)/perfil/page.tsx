import { eq } from "drizzle-orm";
import Link from "next/link";

import { parceiros } from "../../../../../db/schema";
import { PixForm, TrocarSenhaForm } from "@/components/portal-parceiro/auth-forms";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { formatCpfOrCnpj, limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { formatPhoneBr } from "@/lib/formatters/phone";
import { CREDIOS, normalizarProdutos } from "@/lib/portal-parceiro/contrato/modelo";
import { exigirParceiro } from "@/lib/portal-parceiro/sessao";
import { PRODUTO_LABEL } from "@/lib/produtos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perfil" };

/** O que o parceiro declarou sobre a atividade do CNPJ. */
const ATIVIDADE = {
  sim: "Já tem a atividade de intermediação",
  nao: "Ainda não tem a atividade de intermediação",
  nao_sei: "Falta confirmar a atividade de intermediação",
} as const;

export default async function PerfilPage() {
  const sessao = await exigirParceiro("/portal-parceiro/perfil");
  const [p] = await db
    .select({
      empresa: parceiros.empresa,
      cpfCnpj: parceiros.cpfCnpj,
      whatsapp: parceiros.whatsapp,
      cidade: parceiros.cidade,
      estado: parceiros.estado,
      representanteNome: parceiros.representanteNome,
      atividadeIntermediacao: parceiros.atividadeIntermediacao,
      pixChave: parceiros.pixChave,
    })
    .from(parceiros)
    .where(eq(parceiros.id, sessao.parceiroId))
    .limit(1);
  const pj = limparDocumento(p?.cpfCnpj).length === 14;
  const produtos = normalizarProdutos(sessao.produtosHabilitados);
  const local = [p?.cidade, p?.estado].filter(Boolean).join("/");

  // O que a Credios tem no cadastro. Linha sem dado só aparece quando faz falta.
  const dados: [string, string | null][] = [
    ["Nome", sessao.parceiroNome],
    ...(p?.empresa ? ([["Empresa", p.empresa]] as [string, string][]) : []),
    [pj ? "CNPJ" : "CPF ou CNPJ", p?.cpfCnpj ? formatCpfOrCnpj(p.cpfCnpj) : null],
    ...(pj ? ([["Quem assina pela empresa", p?.representanteNome ?? null]] as [string, string | null][]) : []),
    ...(pj && p?.atividadeIntermediacao
      ? ([
          ["Atividade do CNPJ", ATIVIDADE[p.atividadeIntermediacao]],
        ] as [string, string][])
      : []),
    ["WhatsApp", p?.whatsapp ? formatPhoneBr(p.whatsapp) : null],
    ["Cidade", local || null],
    ["E-mail de acesso", sessao.email],
  ];

  return (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">Perfil</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Seus dados</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <dl className="grid grid-cols-[minmax(0,1fr)] gap-y-1 text-sm sm:grid-cols-[max-content_minmax(0,1fr)] sm:gap-x-6 sm:gap-y-2">
            {dados.map(([rotulo, valor]) => (
              <div key={rotulo} className="mb-2 sm:contents">
                <dt className="text-muted-foreground">{rotulo}</dt>
                <dd className="min-w-0 wrap-anywhere">
                  {valor ?? <span className="text-muted-foreground">Não informado</span>}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            Para mudar algum destes dados, escreva para{" "}
            <a href={`mailto:${CREDIOS.emailParcerias}`} className="text-primary hover:underline">
              {CREDIOS.emailParcerias}
            </a>
            .
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Produtos que você pode indicar</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {produtos.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum produto liberado no seu cadastro ainda. Fale com a gente para incluir.
            </p>
          ) : (
            <ul className="divide-y text-sm">
              {produtos.map((produto) => {
                const liberado = sessao.produtosLiberados.includes(produto);
                return (
                  <li key={produto} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                    <span className="font-medium">{PRODUTO_LABEL[produto]}</span>
                    {liberado ? (
                      <span className="text-success-fg">Liberado</span>
                    ) : (
                      <Link
                        href="/portal-parceiro/contrato"
                        prefetch={false}
                        className="inline-flex min-h-11 items-center text-primary hover:underline sm:min-h-0"
                      >
                        Falta assinar o contrato
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card id="pagamento" className="scroll-mt-28">
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Pagamento</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <PixForm pixAtual={p?.pixChave ?? null} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            <h2>Alterar senha</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <TrocarSenhaForm />
        </CardContent>
      </Card>
    </>
  );
}
