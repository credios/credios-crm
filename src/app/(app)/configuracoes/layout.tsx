import { redirect } from "next/navigation";

import { ConfiguracoesShell } from "@/components/configuracoes/configuracoes-nav";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";

export default async function ConfiguracoesLayout({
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
