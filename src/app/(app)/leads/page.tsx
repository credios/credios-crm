import Link from "next/link";
import { redirect } from "next/navigation";

import { LeadList } from "@/components/leads/lead-list";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import {
  listConsultoresAtivos,
  listLeads,
} from "@/lib/leads/list-leads";
import { getSavedLeadViews } from "@/lib/leads/saved-views";
import { listActiveSources } from "@/lib/tracking/resolver";
import { listLeadsQuerySchema } from "@/lib/validators/lead";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { LeadsSections } from "@/components/shared/secoes";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LeadsPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");

  const raw = await searchParams;
  // searchParams pode trazer string[] em params multivaluados — pegamos primeiro só.
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string") flat[k] = v;
    else if (Array.isArray(v) && v.length > 0) flat[k] = v[0]!;
  }
  const filters = listLeadsQuerySchema.parse(flat);

  // listLeads é crítico — sem ele a página não tem o que mostrar.
  // consultores/sources são pra dropdowns de filtro: se falharem, não
  // vale derrubar a página inteira. Isolamos com .catch().
  const [result, consultores, sources, savedViews] = await Promise.all([
    listLeads(filters, user),
    listConsultoresAtivos().catch(() => []),
    listActiveSources().catch(() => []),
    getSavedLeadViews(user.id).catch(() => []),
  ]);

  return (
    <>
      <PageWidth width="full" />
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        count={result.pagination.total}
        tabs={<LeadsSections />}
      />
      {(filters.ultimoContato || filters.sla || filters.acao) && (
        <AtalhoSaudeAviso filters={filters} total={result.pagination.total} />
      )}
      <LeadList
        result={result}
        consultores={consultores}
        sources={sources}
        isAdmin={isAdmin(user)}
        savedViews={savedViews}
      />
    </div>
    </>
  );
}

const ROTULO_ATALHO = {
  ultimoContato: "Sem contato há 5 dias ou mais",
  sla: "Primeiro contato atrasado (mais de 30 minutos)",
  acao: "Aguardando minha ação",
} as const;

/** Mostra de onde veio a lista aberta por "Ver lista" em Meu desempenho. */
function AtalhoSaudeAviso({
  filters,
  total,
}: {
  filters: ReturnType<typeof listLeadsQuerySchema.parse>;
  total: number;
}) {
  const rotulos = [
    filters.ultimoContato && ROTULO_ATALHO.ultimoContato,
    filters.sla && ROTULO_ATALHO.sla,
    filters.acao && ROTULO_ATALHO.acao,
  ].filter(Boolean);
  const voltar = filters.consultorId
    ? `/meu-desempenho?consultor=${encodeURIComponent(filters.consultorId)}`
    : "/meu-desempenho";
  return (
    <p className="flex flex-wrap items-center gap-x-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <span className="font-medium">{rotulos.join(" · ")}</span>
      <span className="text-muted-foreground">
        {total} {total === 1 ? "lead" : "leads"}
      </span>
      <Link href={voltar} className="ml-auto text-primary hover:underline">
        Voltar para Meu desempenho
      </Link>
    </p>
  );
}
