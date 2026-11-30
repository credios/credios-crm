import { Plus } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LeadKanban } from "@/components/leads/lead-kanban";
import { Money } from "@/components/shared/money";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { LeadsSections } from "@/components/shared/secoes";
import { Button } from "@/components/ui/button";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import {
  listConsultoresAtivos,
  listLeadsForKanban,
} from "@/lib/leads/list-leads";
import { listActiveStatuses } from "@/lib/status/queries";
import { listActiveSources } from "@/lib/tracking/resolver";
import { listLeadsQuerySchema } from "@/lib/validators/lead";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function KanbanPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");

  const raw = await searchParams;
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") flat[k] = v;
    else if (Array.isArray(v) && v.length > 0) flat[k] = v[0]!;
  }
  // Default sort do kanban: último contato ASC NULLS FIRST. Resultado:
  // leads sem contato (recém-chegados) e leads esquecidos (contato antigo)
  // bordam pra cima das colunas; leads contatados recentemente ficam embaixo.
  // Ajuda o consultor a focar primeiro no que pode estar sendo perdido.
  // URL pode sobrescrever (`?sortBy=criado_em&sortDir=desc` continua funcionando).
  if (!flat.sortBy) flat.sortBy = "ultimo_contato";
  if (!flat.sortDir) flat.sortDir = "asc";
  const filters = listLeadsQuerySchema.parse(flat);

  const [leads, consultores, sources, statuses] = await Promise.all([
    listLeadsForKanban(filters, user),
    listConsultoresAtivos().catch(() => []),
    listActiveSources().catch(() => []),
    listActiveStatuses(),
  ]);

  // Total buscado no quadro (o do "Leads 000 · R$ 00 mi" do plano de design).
  const somaCentavos = leads.reduce((acc, l) => acc + (l.valorCreditoCentavos ?? 0), 0);

  return (
    <>
      <PageWidth width="full" />
      {/* No desktop o quadro ocupa a altura que sobra: 100dvh menos o cabeçalho
          de 48 px, o respiro de cima do layout (20 px) e 16 px de folga embaixo
          (o layout reserva 32 px; `-mb-4` devolve metade). A página não rola,
          só as colunas e o quadro na horizontal. */}
      <div className="flex flex-col md:-mb-4 md:h-[calc(100dvh-5.25rem)]">
        <PageHeader
          title="Leads"
          count={leads.length}
          tabs={<LeadsSections />}
          actions={
            <>
              {somaCentavos > 0 && (
                <span className="text-sm whitespace-nowrap text-fg-tertiary tabular-nums">
                  <Money centavos={somaCentavos} /> buscados
                </span>
              )}
              {/* Marketing não cria lead (§6.3); a rota também recusa. */}
              {user.perfil !== "marketing" && (
                <Button
                  nativeButton={false}
                  render={
                    <Link href="/leads/novo">
                      <Plus aria-hidden /> Novo lead
                    </Link>
                  }
                />
              )}
            </>
          }
        />
        <LeadKanban
          leads={leads}
          consultores={consultores}
          sources={sources}
          canCloseOrReopen={isAdmin(user)}
          perfil={user.perfil}
          userId={user.id}
          statuses={statuses.map((s) => ({
            key: s.key,
            label: s.label,
            eTerminal: s.eTerminal,
          }))}
        />
      </div>
    </>
  );
}
