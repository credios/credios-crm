import Link from "next/link";
import { redirect } from "next/navigation";

import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Stat, StatGroup } from "@/components/shared/stat";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { formatDateTimeBr } from "@/lib/formatters/date";
import { getGoogleAdsConversionsOverview } from "@/lib/google-ads/queries";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  qualified: "Lead qualificado",
  closed: "Negócio fechado",
};

const STATUS_META: Record<
  string,
  { label: string; variant: "success" | "neutral" | "danger" | "warning" | "outline" }
> = {
  uploaded: { label: "Enviada", variant: "success" },
  pending: { label: "Pendente", variant: "neutral" },
  failed: { label: "Falhou", variant: "danger" },
  retract_unsupported: { label: "Desqualificado, sem retratação", variant: "warning" },
};

export default async function GoogleAdsConfigPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const { totals, byAction, valueUploadedCents, recent } =
    await getGoogleAdsConversionsOverview();

  return (
    <>
      <PageHeader
        title="Google Ads"
        description="Conversões que o CRM enviou ao Google Ads. O painel do Google leva de 24 a 48 horas para refletir."
      />

      <StatGroup className="mb-4">
        <Stat label="Qualificados enviados" value={String(byAction.qualifiedUploaded)} />
        <Stat label="Fechados enviados" value={String(byAction.closedUploaded)} />
        <Stat label="Valor enviado" value={formatBrlFromCents(valueUploadedCents)} />
        <Stat
          label="Pendentes / com falha"
          value={`${totals.pending} / ${totals.failed}`}
          tone={totals.failed > 0 ? "danger" : undefined}
        />
      </StatGroup>

      {totals.failed > 0 && (
        <Alert variant="danger" className="mb-4">
          <AlertDescription>
            {totals.failed} conversão(ões) com falha de envio. O sistema tenta de novo a cada 15
            minutos; o motivo aparece na coluna Erro.
          </AlertDescription>
        </Alert>
      )}

      {recent.length === 0 ? (
        <EmptyState
          title="Nenhuma conversão enviada ainda"
          description="Quando um lead de anúncio entrar em negociação ou fechar, aparece aqui."
        />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Data</Th>
              <Th>Lead</Th>
              <Th>Sinal</Th>
              <Th>Situação</Th>
              <Th numeric>Valor</Th>
              <Th>GCLID</Th>
              <Th>Erro</Th>
            </Tr>
          </THead>
          <TBody>
            {recent.map((r) => {
              const sm = STATUS_META[r.status] ?? { label: r.status, variant: "outline" as const };
              return (
                <Tr key={r.id}>
                  <Td className="text-fg-secondary">{formatDateTimeBr(r.conversionAt)}</Td>
                  <Td className="min-w-32">
                    <Link href={`/leads/${r.leadId}`} className="text-text-link hover:underline">
                      {r.leadNome ?? "Abrir ficha"}
                    </Link>
                  </Td>
                  <Td>{ACTION_LABEL[r.conversionAction] ?? r.conversionAction}</Td>
                  <Td>
                    <Badge variant={sm.variant}>{sm.label}</Badge>
                    {r.attempts > 1 && (
                      <span className="ml-1.5 text-xs text-fg-tertiary">{r.attempts} tentativas</span>
                    )}
                  </Td>
                  <Td numeric>{r.valueCents != null ? formatBrlFromCents(r.valueCents) : "—"}</Td>
                  <Td className="text-fg-secondary">{r.gclid ? "Sim" : "—"}</Td>
                  <Td className="min-w-40 text-xs text-fg-secondary" title={r.error ?? undefined}>
                    {r.error ?? "—"}
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}
    </>
  );
}
