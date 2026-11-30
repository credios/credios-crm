import { redirect } from "next/navigation";

import { ConfiguracoesShell } from "@/components/configuracoes/configuracoes-nav";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";

// A Auditoria mora em Configurações > Equipe: mantém o endereço /audit e
// mostra a mesma navegação interna.
export default async function AuditLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const appUser = await getAppUser();
  if (!isAdmin(appUser)) {
    redirect("/sem-permissao");
  }
  return <ConfiguracoesShell>{children}</ConfiguracoesShell>;
}
