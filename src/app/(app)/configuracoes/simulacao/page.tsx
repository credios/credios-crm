import { redirect } from "next/navigation";

import { SimulacaoConfigEditor } from "./simulacao-editor";
import { AreaFormulario } from "@/components/configuracoes/configuracoes-nav";
import { PageHeader } from "@/components/shared/page-header";
import { getAppUser } from "@/lib/auth/get-app-user";
import { getSimulacaoConfig } from "@/lib/simulador/config";

export const dynamic = "force-dynamic";

export default async function SimulacaoConfigPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (user.perfil !== "admin") redirect("/sem-permissao");

  const config = await getSimulacaoConfig();

  return (
    <AreaFormulario>
      <PageHeader
        title="Proposta (CGI)"
        description="Taxas, seguros, prazos e regras da proposta gerada na ficha do lead e da simulação que a Heloísa envia. O que mudar aqui vale a partir da próxima."
      />
      <SimulacaoConfigEditor initial={config} />
    </AreaFormulario>
  );
}
