import { SpeedInsights } from "@vercel/speed-insights/next";
import { redirect } from "next/navigation";

import { BottomNav } from "@/components/shared/bottom-nav";
import { CommandPaletteLoader } from "@/components/shared/command-palette-loader";
import { CrediosLogo } from "@/components/shared/credios-logo";
import { Header } from "@/components/shared/header";
import { Sidebar } from "@/components/shared/sidebar";
import { StaleVersionDetector } from "@/components/shared/stale-version-detector";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin, shouldEnforceMfa } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const appUser = await getAppUser();
  if (!appUser) redirect("/login");

  if (!appUser.ativo) {
    redirect("/sem-permissao");
  }

  if (!appUser.nome) {
    redirect("/primeiro-acesso");
  }

  if (shouldEnforceMfa(appUser)) {
    const supabase = await createClient();
    // getAuthenticatorAssuranceLevel lê a sessão local (sem rede). nextLevel
    // "aal2" = já tem fator TOTP verificado. Só quando ele diz que NÃO tem é
    // que confirmamos no servidor (listFactors faz uma ida ao Auth) — antes
    // essa ida acontecia em toda navegação de admin.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.nextLevel !== "aal2") {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const hasVerifiedFactor =
        factors?.totp?.some((f) => f.status === "verified") ?? false;
      if (!hasVerifiedFactor) {
        redirect("/primeiro-acesso");
      }
    }
    if (aal?.currentLevel === "aal1" && aal?.nextLevel === "aal2") {
      redirect("/desafio-mfa");
    }
  }

  return (
    // data-app="crm": escopo dos tokens do CRM interno (plano de design, E2).
    // Os portais e o login não têm esse atributo e ficam como estão.
    <div data-app="crm" className="flex min-h-screen bg-background">
      <aside className="surface-frosted hidden md:flex w-60 shrink-0 flex-col rounded-none border-y-0 border-l-0 border-r">
        <div className="flex h-16 flex-col justify-center gap-1 px-5">
          <CrediosLogo size="md" />
          <span className="self-start font-mono text-[10px] uppercase tracking-[0.22em] text-gold-700 dark:text-gold-400 pl-7">
            CRM
          </span>
        </div>
        <Sidebar
          isAdmin={isAdmin(appUser)}
          isConsultor={appUser.perfil === "consultor"}
          isMarketing={appUser.perfil === "marketing"}
          className="flex-1"
        />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          user={{
            nome: appUser.nome,
            email: appUser.email,
            perfil: appUser.perfil,
          }}
        />
        <main className="flex-1 overflow-y-auto p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:p-6 md:pb-8 lg:p-8">
          <div className="mx-auto w-full max-w-7xl">{children}</div>
        </main>
      </div>
      {/* A busca rápida vale para todos os perfis (marketing busca só por nome,
          regra em lib/leads/busca.ts). Antes o botão aparecia no cabeçalho do
          marketing e não abria nada. A navegação inferior segue só para quem
          atende leads. */}
      <CommandPaletteLoader />
      {appUser.perfil !== "marketing" && <BottomNav />}
      {/* Detecta deploy novo e mostra banner persistente "Recarregar".
          Evita o cenário onde consultor está com aba antiga e código novo
          já foi feito deploy (gerou bug das mensagens com {{saudacao}}
          literal pro Rodrigo em 2026-05). */}
      <StaleVersionDetector />
      {/* Web Vitals reais (INP do clique em filtro, LCP) — só na área logada:
          páginas públicas com token na URL ficam de fora. */}
      <SpeedInsights />
    </div>
  );
}
