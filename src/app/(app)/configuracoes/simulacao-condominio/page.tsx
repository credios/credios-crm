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
        description="Taxa por prazo e regras da simulação em PDF que o parceiro de condomínio gera no portal. As simulações já geradas mantêm as taxas da época."
      />
      <SimulacaoCondominioEditor initial={config} />
    </AreaFormulario>
  );
}
