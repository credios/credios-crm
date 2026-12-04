import Link from "next/link";

import { RedefinirForm } from "@/components/portal-parceiro/auth-forms";
import { lerReset } from "@/lib/portal-parceiro/conta";

export const metadata = { title: "Nova senha" };

type Props = { params: Promise<{ token: string }> };

export default async function RedefinirSenhaPage({ params }: Props) {
  const { token } = await params;
  // Confere o link ANTES de pedir a senha — antes a pessoa digitava a senha
  // duas vezes e só então descobria que o link tinha vencido.
  const reset = await lerReset(token);
  if (!reset) {
    return (
      <div className="space-y-3">
        <h1 className="text-lg font-semibold">Este link expirou</h1>
        <p className="text-sm text-muted-foreground">
          O link para criar uma nova senha vale por 1 hora e só pode ser usado uma vez.
          Peça outro com o e-mail cadastrado na Credios.
        </p>
        <div className="flex flex-col gap-2 pt-1">
          <Link
            href="/portal-parceiro/recuperar-senha"
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Receber um novo link
          </Link>
          <Link href="/portal-parceiro/entrar" className="text-center text-sm text-primary hover:underline">
            Voltar para o login
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Defina a nova senha</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Login: <strong>{reset.email}</strong>
        </p>
      </div>
      <RedefinirForm token={token} />
    </div>
  );
}
