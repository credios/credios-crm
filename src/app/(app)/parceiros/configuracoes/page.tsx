import { redirect } from "next/navigation";

import { ParceirosConfigForm } from "@/components/parceiros/parceiros-config-form";
import { ParceirosSecoes } from "@/components/parceiros/parceiros-secoes";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { lerConfigParceiros } from "@/lib/parceiros/atribuicao";

export const dynamic = "force-dynamic";

export default async function ParceirosConfiguracoesPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/parceiros");
  const config = await lerConfigParceiros();
  return (
    <>
      <PageWidth width="form" />
      <PageHeader title="Parceiros" description="Como os parceiros e os leads deles são distribuídos." />
      <ParceirosSecoes gestor admin />
      <ParceirosConfigForm inicial={config} />
    </>
  );
}
