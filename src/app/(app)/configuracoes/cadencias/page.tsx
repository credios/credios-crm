import { redirect } from "next/navigation";

import { CadenciasEditor } from "./cadencias-editor";
import { PageHeader } from "@/components/shared/page-header";
import { getAppUser } from "@/lib/auth/get-app-user";

export const dynamic = "force-dynamic";

export default async function CadenciasPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (user.perfil !== "admin") redirect("/sem-permissao");

  return (
    <>
      <PageHeader
        title="Cadências"
        description="Os passos de acompanhamento que a Minha mesa mostra em cada etapa. O que mudar aqui vale na hora; o último passo é sempre a decisão de continuar ou encerrar."
      />
      <CadenciasEditor />
    </>
  );
}
