import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";

import { users } from "../../../../../db/schema";
import { ParceirosConfigForm } from "@/components/parceiros/parceiros-config-form";
import { ParceirosConfigHeloisa } from "@/components/parceiros/parceiros-config-heloisa";
import { ParceirosSecoes } from "@/components/parceiros/parceiros-secoes";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { quemFala } from "@/lib/leads/numero-consultor";
import { lerConfigParceiros } from "@/lib/parceiros/atribuicao";
import { contatoRelacionamento } from "@/lib/portal-parceiro/contato";
import { portalParceiroUrl } from "@/lib/portal-parceiro/email";

export const dynamic = "force-dynamic";

export default async function ParceirosConfiguracoesPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/parceiros");
  const [config, contato, pessoas] = await Promise.all([
    lerConfigParceiros(),
    contatoRelacionamento(),
    db
      .select({ id: users.id, nome: users.nome, email: users.email })
      .from(users)
      .where(eq(users.ativo, true))
      .orderBy(asc(users.nome)),
  ]);
  return (
    <>
      <PageWidth width="form" />
      <PageHeader title="Parceiros" description="Distribuição, contato, Heloísa e cadastro dos parceiros." />
      <ParceirosSecoes gestor admin />
      <ParceirosConfigForm
        inicial={{
          condominioParaResponsavel: config.condominioParaResponsavel,
          distribuirTriagem: config.distribuirTriagem,
        }}
      />
      <ParceirosConfigHeloisa
        inicial={{
          relacionamentoUserId: config.relacionamentoUserId,
          relacionamentoCargo: config.relacionamentoCargo,
          heloisaParceiros: config.heloisaParceiros,
          cadastroPublico: config.cadastroPublico,
          limiteVolumeCpfCentavos: config.limiteVolumeCpfCentavos,
        }}
        pessoas={pessoas.map((u) => {
          const { numero } = quemFala(u);
          return {
            ...u,
            whatsapp: numero ? `+${numero}` : null,
            foto: contato?.email === u.email ? contato.foto : null,
          };
        })}
        enderecoCadastro={portalParceiroUrl("/cadastro")}
      />
      <p className="mt-6 text-xs text-fg-secondary">
        Quem tem o módulo de parceiros se define em{" "}
        <Link href="/configuracoes/usuarios" className="text-text-link hover:underline">
          Configurações → Usuários
        </Link>
        .
      </p>
    </>
  );
}
