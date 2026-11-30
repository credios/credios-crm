import { redirect } from "next/navigation";

import { AparenciaCard } from "@/components/auth/aparencia-card";
import { MfaDisableButton } from "@/components/auth/mfa-disable-button";
import { MfaEnrollForm } from "@/components/auth/mfa-enroll-form";
import { ProfileForm } from "@/components/auth/profile-form";
import { SetPasswordForm } from "@/components/auth/set-password-form";
import { DefinitionList } from "@/components/shared/definition-list";
import { PageHeader } from "@/components/shared/page-header";
import { PageWidth } from "@/components/shared/page-width";
import { Section } from "@/components/shared/section";
import { Badge } from "@/components/ui/badge";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import { PERFIL_LABEL } from "@/lib/auth/types";
import { createClient } from "@/lib/supabase/server";

import { disableMfaAction, updatePasswordAction, updateProfileAction } from "./actions";

export default async function PerfilPage() {
  const appUser = await getAppUser();
  if (!appUser) redirect("/login");

  const supabase = await createClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verifiedTotp = factors?.totp?.find((f) => f.status === "verified") ?? null;
  const admin = isAdmin(appUser);

  return (
    <>
      <PageWidth width="form" />
      <PageHeader
        title="Meu perfil"
        description="Aparência do CRM, segurança da conta e seus dados."
      />

      <Section title="Aparência" bare>
        <AparenciaCard />
      </Section>

      <Section title="Segurança">
        <div className="space-y-6">
          <div>
            <h3 className="text-sm font-medium text-fg-primary">Senha</h3>
            <p className="mb-3 mt-0.5 text-sm text-fg-secondary">
              Defina uma senha para entrar com e-mail e senha, além do Google.
            </p>
            <SetPasswordForm action={updatePasswordAction} />
          </div>

          <div className="border-t border-line-subtle pt-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-medium text-fg-primary">
                  Verificação em duas etapas (2FA)
                  {verifiedTotp && <Badge variant="success">Ativa</Badge>}
                </h3>
                <p className="mt-0.5 text-sm text-fg-secondary">
                  {admin ? "Obrigatória para administradores." : "Recomendada para todas as contas."}
                </p>
              </div>
              {verifiedTotp && !admin && (
                <MfaDisableButton factorId={verifiedTotp.id} action={disableMfaAction} />
              )}
            </div>
            <div className="mt-3">
              {verifiedTotp ? (
                <p className="text-sm text-fg-secondary">
                  O aplicativo autenticador está configurado.
                  {admin &&
                    " Para trocar de aplicativo, um administrador pode redefinir o seu 2FA em Configurações, em Usuários."}
                </p>
              ) : (
                <MfaEnrollForm redirectTo="/perfil" />
              )}
            </div>
          </div>
        </div>
      </Section>

      <Section title="Dados">
        <DefinitionList
          mostrarVazios
          className="mb-4"
          campos={[
            { label: "E-mail", valor: appUser.email },
            { label: "Perfil", valor: PERFIL_LABEL[appUser.perfil] },
          ]}
        />
        <ProfileForm
          defaults={{ nome: appUser.nome, whatsapp: appUser.whatsapp }}
          action={updateProfileAction}
        />
      </Section>
    </>
  );
}
