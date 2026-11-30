import { redirect } from "next/navigation";

import { LeadsNovosBoard } from "@/components/leads-novos/leads-novos-board";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { listLeadsNovosSemConsultor } from "@/lib/leads/list-leads-novos";
import { fetchConsultoresAtivos } from "@/lib/reports/queries";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { LeadsSections } from "@/components/shared/secoes";

// Página dynamic por auth (cookies). revalidate=60 cobre Data Cache de
// fetchConsultoresAtivos (já cacheada em queries.ts). A query principal
// (leads sem consultor) NÃO é cacheada — esta página é "tempo real" pra
// admin triagem; queremos ver leads novos chegando assim que entram.
export const revalidate = 60;
export const maxDuration = 30;

export default async function LeadsNovosPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const [leads, consultores] = await Promise.all([
    listLeadsNovosSemConsultor(),
    fetchConsultoresAtivos(),
  ]);

  return (
    <>
      <PageWidth width="full" />
    <div className="space-y-5">
      <PageHeader title="Sem dono" count={leads.length} tabs={<LeadsSections />} />

      <LeadsNovosBoard initial={leads} consultores={consultores} />
    </div>
    </>
  );
}
