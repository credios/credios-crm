import { and, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";

import { users as usersTable } from "../../../../../db/schema";
import { ParceiroForm } from "@/components/parceiros/parceiro-form";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { getAppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import {
  podeAtribuirParceiros,
  podeCadastrarParceiro,
  podeSerResponsavel,
} from "@/lib/parceiros/acesso";

export const dynamic = "force-dynamic";

export default async function NovoParceiroPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!podeCadastrarParceiro(user)) redirect("/sem-permissao");
  const gestor = podeAtribuirParceiros(user);

  // Responsável: quem pode ter carteira (só admin/gerente escolhem; os demais
  // cadastram para a própria carteira).
  const consultores = gestor
    ? await db
        .select({
          id: usersTable.id,
          nome: usersTable.nome,
          perfil: usersTable.perfil,
          ativo: usersTable.ativo,
          moduloParceiros: usersTable.moduloParceiros,
        })
        .from(usersTable)
        .where(
          and(
            eq(usersTable.ativo, true),
            inArray(usersTable.perfil, ["admin", "gerente", "consultor"]),
          ),
        )
        .orderBy(usersTable.nome)
        .then((rows) => rows.filter(podeSerResponsavel).map((u) => ({ id: u.id, nome: u.nome })))
    : [];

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
        description={
          gestor
            ? "Cadastro manual. Os candidatos do site entram sozinhos na triagem."
            : "O parceiro entra na sua carteira e os clientes que ele indicar vêm para você."
        }
      />
      <ParceiroForm consultores={consultores} isAdmin={gestor} />
    </>
  );
}
