import type { Metadata } from "next";

import { CadastroForm } from "@/components/portal-parceiro/cadastro-form";
import { heloisaAtendeParceiros, lerConfigParceiros } from "@/lib/parceiros/atribuicao";
import { lerLinkCadastro } from "@/lib/parceiros/link-cadastro";

import { CadastroFechado } from "../fechado";

// Cadastro pelo link que a Heloísa manda na conversa. O endereço leva só um
// código aleatório; os dados já informados vêm do banco.
export const metadata: Metadata = {
  title: "Cadastro de parceiro",
  robots: { index: false, follow: false },
  // O código não sai para outro site junto com o endereço da página.
  referrer: "same-origin",
};

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export default async function CadastroPeloLinkPage({ params }: Props) {
  const { token } = await params;
  const [link, comHeloisa] = await Promise.all([lerLinkCadastro(token).catch(() => null), heloisaAtendeParceiros()]);
  if (link) {
    return <CadastroForm link={{ token, telefone: link.telefone, dados: link.dados }} comHeloisa={comHeloisa} />;
  }
  const config = await lerConfigParceiros().catch(() => null);
  return config?.cadastroPublico ? <CadastroForm linkVencido comHeloisa={comHeloisa} /> : <CadastroFechado linkVencido />;
}
