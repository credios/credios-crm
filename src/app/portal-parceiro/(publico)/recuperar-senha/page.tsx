import Link from "next/link";

import { RecuperarForm } from "@/components/portal-parceiro/auth-forms";

export const metadata = { title: "Acessar o portal" };

export default function RecuperarSenhaPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Primeiro acesso ou nova senha</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Informe o e-mail cadastrado na Credios. Enviamos um link para você criar a sua
          senha. Vale tanto para o primeiro acesso quanto para quem esqueceu.
        </p>
      </div>
      <RecuperarForm />
      <p className="text-center text-sm">
        <Link href="/portal-parceiro/entrar" className="text-primary hover:underline">
          Voltar para o login
        </Link>
      </p>
    </div>
  );
}
