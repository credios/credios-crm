import { subDays } from "date-fns";
import { redirect } from "next/navigation";

import { GoogleAdsClient } from "@/components/relatorios/google-ads-client";
import { getAppUser } from "@/lib/auth/get-app-user";
import { listLeadsGoogleAds } from "@/lib/leads/list-leads-google-ads";
import type { LeadRow } from "@/lib/leads/list-leads";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { RelatoriosSections } from "@/components/shared/secoes";

export const dynamic = "force-dynamic";
export const revalidate = 60;

export default async function GoogleAdsPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");

  const to = new Date();
  const from = subDays(to, 90);

  const rows = await listLeadsGoogleAds(user, { from, to });

  return (
    <>
      <PageWidth width="full" />
      <PageHeader
        title="Google Ads"
        description="Leads de origem Google nos últimos 90 dias. Mostra até 500 leads."
        tabs={<RelatoriosSections />}
      />
      <GoogleAdsClient leads={rows as unknown as LeadRow[]} />
    </>
  );
}
