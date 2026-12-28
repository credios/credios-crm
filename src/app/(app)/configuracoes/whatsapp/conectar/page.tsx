import { redirect } from "next/navigation";

import { ConectarNumero } from "@/components/configuracoes/conectar-numero";
import { PageHeader } from "@/components/shared/page-header";
import { Section } from "@/components/shared/section";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

const ANTES = [
  "Você continua usando o WhatsApp Business no celular como hoje.",
  "O WhatsApp Web e os outros aparelhos ligados ao número são desconectados. É só ligar de novo depois.",
  "Todas as conversas novas do número ficam guardadas no CRM, inclusive com quem não é cliente. Só administradores veem.",
  "Conversas em grupo não entram no CRM.",
  "Nas conversas individuais, mensagens temporárias, visualização única e localização ao vivo deixam de funcionar.",
];

export default async function ConectarNumeroPage() {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  return (
    <>
      <PageHeader
        title="Conectar um número"
        description="Traz para o CRM as mensagens de um número que você usa no aplicativo WhatsApp Business."
      />
      <Section title="Antes de começar" bare>
        <ul className="max-w-2xl list-disc space-y-1.5 pl-4 text-sm text-fg-secondary">
          {ANTES.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Section>
      <Section title="Conectar">
        <ConectarNumero />
      </Section>
    </>
  );
}
