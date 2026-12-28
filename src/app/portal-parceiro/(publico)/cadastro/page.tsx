import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CadastroForm } from "@/components/portal-parceiro/cadastro-form";
import { heloisaAtendeParceiros, lerConfigParceiros } from "@/lib/parceiros/atribuicao";
import { getParceiroSessao } from "@/lib/portal-parceiro/sessao";

import { CadastroFechado } from "./fechado";

export const metadata: Metadata = {
  title: "Cadastro de parceiro",
  robots: { index: false, follow: false },
};

// Aberta ou fechada é decisão do banco: nunca pode sair pronta do build.
export const dynamic = "force-dynamic";

export default async function CadastroPage() {
  if (await getParceiroSessao()) redirect("/portal-parceiro");
  const [config, comHeloisa] = await Promise.all([lerConfigParceiros().catch(() => null), heloisaAtendeParceiros()]);
  return config?.cadastroPublico ? <CadastroForm comHeloisa={comHeloisa} /> : <CadastroFechado />;
}
