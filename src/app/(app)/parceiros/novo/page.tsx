import { and, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";

import { users as usersTable } from "../../../../../db/schema";
import { ParceiroForm } from "@/components/parceiros/parceiro-form";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function NovoParceiroPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const consultores = await db
    .select({ id: usersTable.id, nome: usersTable.nome })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.ativo, true),
        inArray(usersTable.perfil, ["admin", "gerente", "consultor"]),
      ),
    )
    .orderBy(usersTable.nome);

  return (
    <>
      <PageWidth width="form" />
      <PageHeader
        breadcrumb={
          <Link
            href="/parceiros"
            className="text-sm font-normal text-fg-secondary hover:text-fg-primary"
          >
            Parceiros <span className="text-fg-faint-2">/</span>
          </Link>
        }
        title="Novo parceiro"
        description="Cadastro manual. Os candidatos do site entram sozinhos na triagem."
      />
      <ParceiroForm consultores={consultores} isAdmin />
    </>
  );
}
