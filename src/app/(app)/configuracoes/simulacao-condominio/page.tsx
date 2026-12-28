import { redirect } from "next/navigation";

import { SimulacaoCondominioEditor } from "./simulacao-condominio-editor";
import { AreaFormulario } from "@/components/configuracoes/configuracoes-nav";
import { PageHeader } from "@/components/shared/page-header";
import { getAppUser } from "@/lib/auth/get-app-user";
import { getSimulacaoCondominioConfig } from "@/lib/simulador/config";

export const dynamic = "force-dynamic";

export default async function SimulacaoCondominioConfigPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (user.perfil !== "admin") redirect("/sem-permissao");

  const config = await getSimulacaoCondominioConfig();

  return (
    <AreaFormulario>
      <PageHeader
        title="Condomínio"
        description="Juros do crédito para condomínio. Valem para o link de simulação do síndico e para o simulador do portal de parceiros. Links e simulações já gerados mantêm os juros da época."
      />
      <SimulacaoCondominioEditor initial={config} />
    </AreaFormulario>
  );
}
