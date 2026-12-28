import Link from "next/link";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/portal-parceiro/auth-forms";
import { lerConfigParceiros } from "@/lib/parceiros/atribuicao";
import { getParceiroSessao, voltarSeguro } from "@/lib/portal-parceiro/sessao";

export const metadata = { title: "Entrar" };

type Props = { searchParams: Promise<{ senha?: string; voltar?: string | string[] }> };

export default async function EntrarPage({ searchParams }: Props) {
  const { senha, voltar: voltarRaw } = await searchParams;
  // Link de e-mail com a sessão vencida: depois do login, a página que pediu.
  const voltar = voltarSeguro(Array.isArray(voltarRaw) ? voltarRaw[0] : voltarRaw) ?? "/portal-parceiro";
  if (await getParceiroSessao()) redirect(voltar);
  const cadastroPublico = await lerConfigParceiros()
    .then((c) => c.cadastroPublico)
    .catch(() => false);
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Entrar</h1>
      <LoginForm
        aviso={senha === "ok" ? "Senha redefinida. Entre com a nova senha." : undefined}
        voltar={voltar}
      />
      {cadastroPublico && (
        <p className="border-t pt-4 text-center text-sm text-muted-foreground">
          Ainda não é parceiro?{" "}
          <Link href="/portal-parceiro/cadastro" className="font-medium text-primary hover:underline">
            Faça seu cadastro
          </Link>
        </p>
      )}
    </div>
  );
}
