import Link from "next/link";

import { ConviteForm } from "@/components/portal-parceiro/auth-forms";
import { lerConvite } from "@/lib/portal-parceiro/conta";

export const metadata = { title: "Criar senha" };

type Props = { params: Promise<{ token: string }> };

export default async function ConvitePage({ params }: Props) {
  const { token } = await params;
  const convite = await lerConvite(token);

  if (!convite) {
    return (
      <div className="space-y-3">
        <h1 className="text-lg font-semibold">Este link expirou</h1>
        <p className="text-sm text-muted-foreground">
          O link de convite vale por 7 dias e só pode ser usado uma vez. Gere um novo
          agora mesmo com o e-mail cadastrado na Credios.
        </p>
        <div className="flex flex-col gap-2 pt-1">
          <Link
            href="/portal-parceiro/recuperar-senha"
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Receber um novo link
          </Link>
          <Link href="/portal-parceiro/entrar" className="text-center text-sm text-primary hover:underline">
            Já tenho senha
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Crie sua senha</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {convite.nome}, seu login será <strong>{convite.email}</strong>.
        </p>
      </div>
      <ConviteForm token={token} />
    </div>
  );
}
