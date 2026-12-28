import { Download } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ComissaoAcoes } from "@/components/parceiros/comissao-acoes";
import { EmptyState } from "@/components/shared/empty-state";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { Section } from "@/components/shared/section";
import { Stat, StatGroup } from "@/components/shared/stat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { fechadosSemComissao, listarTodasAsComissoes } from "@/lib/parceiros/comissoes";
import { COMISSAO_STATUS_LABEL, type ComissaoStatus } from "@/lib/parceiros/constants";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";

export const dynamic = "force-dynamic";

const dataBr = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : null);
const hoje = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// Comissões de parceiros: visão geral do admin. O que falta registrar (caso a
// caso), o que está a pagar e o que já foi pago.
export default async function ComissoesParceirosPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const [semComissao, comissoes] = await Promise.all([
    fechadosSemComissao(),
    listarTodasAsComissoes(),
  ]);
  const abertas = comissoes.filter((c) => c.status === "prevista" || c.status === "a_pagar");
  const pagas = comissoes.filter((c) => c.status === "paga");
  const totalAberto = abertas.reduce((s, c) => s + c.valorCentavos, 0);
  const totalPago = pagas.reduce((s, c) => s + c.valorCentavos, 0);
  const dia = hoje();

  const tabela = (lista: typeof comissoes) => (
    <Table>
      <THead>
        <Tr>
          <Th>Parceiro</Th>
          <Th>Operação</Th>
          <Th>Cálculo</Th>
          <Th numeric>Valor</Th>
          <Th>Situação</Th>
          <Th className="w-px">
            <span className="sr-only">Ações</span>
          </Th>
        </Tr>
      </THead>
      <TBody>
        {lista.map((c) => {
          const vencida = c.status !== "paga" && !!c.vencimento && c.vencimento < dia;
          return (
            <Tr key={c.id}>
              <Td className="min-w-36 font-medium text-fg-primary">
                <Link href={`/parceiros/${c.parceiroId}`} className="hover:underline">
                  {c.parceiroNome}
                </Link>
              </Td>
              <Td className="min-w-36">
                {c.leadId ? (
                  <Link href={`/leads/${c.leadId}`} className="hover:underline">
                    {c.leadNome}
                  </Link>
                ) : (
                  (c.descricao ?? "Avulsa")
                )}
              </Td>
              <Td className="min-w-48 text-xs text-fg-secondary">
                {c.produto ? `${PRODUTO_LABEL_CURTO[c.produto as Produto] ?? c.produto} · ` : ""}
                {c.percentualBps != null && c.baseCentavos != null
                  ? `${(c.percentualBps / 100).toLocaleString("pt-BR")}% sobre ${formatBrlFromCents(c.baseCentavos)}`
                  : "valor caso a caso"}
                {c.pagoEm ? ` · paga em ${dataBr(c.pagoEm)}` : ""}
                {!c.pagoEm && c.vencimento ? ` · vence em ${dataBr(c.vencimento)}` : ""}
              </Td>
              <Td numeric className="min-w-28 font-medium">
                <Money centavos={c.valorCentavos} variant="exato" />
              </Td>
              <Td className="min-w-24">
                {vencida ? (
                  <Badge variant="danger">Vencida</Badge>
                ) : (
                  <Badge variant={c.status === "paga" ? "success" : "outline"}>
                    {COMISSAO_STATUS_LABEL[c.status as ComissaoStatus] ?? c.status}
                  </Badge>
                )}
              </Td>
              <Td className="w-px min-w-72 max-w-none whitespace-normal">
                <ComissaoAcoes
                  c={{
                    id: c.id,
                    parceiroId: c.parceiroId,
                    status: c.status,
                    valorCentavos: c.valorCentavos,
                    rotulo: `${c.parceiroNome} · ${c.leadNome ?? c.descricao ?? "comissão"}`,
                    pixChave: c.pixChave,
                    temComprovante: c.temComprovante,
                    temNota: c.temNota,
                  }}
                />
              </Td>
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );

  return (
    <>
      <PageWidth width="full" />
      <PageHeader
        breadcrumb={
          <Link
            href="/parceiros"
            className="text-sm font-normal text-fg-secondary hover:text-fg-primary"
          >
            Parceiros <span className="text-fg-faint-2">/</span>
          </Link>
        }
        title="Comissões"
        actions={
          // `download`: arquivo gerado por rota de API, não navegação.
          <Button
            variant="outline"
            nativeButton={false}
            render={
              <a href="/api/parceiros/comissoes/export" download>
                <Download className="size-4" /> Exportar CSV
              </a>
            }
          />
        }
      />

      <StatGroup className="mb-2">
        <Stat label="Em aberto" value={<Money centavos={totalAberto} variant="exato" />} />
        <Stat label="Pago" value={<Money centavos={totalPago} variant="exato" />} />
        <Stat
          label="Fechadas sem comissão"
          value={semComissao.length}
          tone={semComissao.length > 0 ? "warning" : undefined}
        />
      </StatGroup>

      {semComissao.length > 0 && (
        <Section title={`Operações fechadas sem comissão registrada (${semComissao.length})`}>
          <p className="mb-3 text-sm text-fg-secondary">
            Em CGI cada comissão é registrada por você. Abra o parceiro: a tela sugere o percentual
            do contrato.
          </p>
          <Table>
            <THead>
              <Tr>
                <Th>Cliente</Th>
                <Th>Produto</Th>
                <Th>Parceiro</Th>
                <Th>Fechada em</Th>
                <Th numeric>Valor liberado</Th>
                <Th className="w-px">
                  <span className="sr-only">Ações</span>
                </Th>
              </Tr>
            </THead>
            <TBody>
              {semComissao.map((l) => (
                <Tr key={l.leadId}>
                  <Td className="min-w-36 font-medium text-fg-primary">
                    <Link href={`/leads/${l.leadId}`} className="hover:underline">
                      {l.leadNome}
                    </Link>
                  </Td>
                  <Td className="text-fg-secondary">
                    {PRODUTO_LABEL_CURTO[l.produto as Produto] ?? l.produto}
                  </Td>
                  <Td className="text-fg-secondary">{l.parceiroNome}</Td>
                  <Td className="text-fg-secondary">{dataBr(l.dataFechamento) ?? "—"}</Td>
                  <Td numeric>
                    {l.valorLiberadoCentavos != null ? (
                      <Money centavos={l.valorLiberadoCentavos} />
                    ) : (
                      "—"
                    )}
                  </Td>
                  <Td className="w-px max-w-none">
                    <Button
                      variant="tonal"
                      size="sm"
                      nativeButton={false}
                      render={<Link href={`/parceiros/${l.parceiroId}`}>Registrar na ficha</Link>}
                    />
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </Section>
      )}

      <Section title={`A pagar (${abertas.length})`}>
        {abertas.length === 0 ? (
          <EmptyState size="section" title="Nenhuma comissão em aberto." />
        ) : (
          tabela(abertas)
        )}
      </Section>

      {pagas.length > 0 && <Section title={`Pagas (${pagas.length})`}>{tabela(pagas)}</Section>}
    </>
  );
}
