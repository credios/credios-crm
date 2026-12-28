import { SpeedInsights } from "@vercel/speed-insights/next";
import { redirect } from "next/navigation";

import { MudarHorarioReuniao } from "@/components/reunioes/mudar-horario";
import { PendenciasReuniao } from "@/components/reunioes/pendencias";
import { AtalhosGlobais } from "@/components/shared/atalhos";
import { BottomNav } from "@/components/shared/bottom-nav";
import { CommandPaletteLoader } from "@/components/shared/command-palette-loader";
import { CrediosLogo } from "@/components/shared/credios-logo";
import { Header } from "@/components/shared/header";
import { Sidebar } from "@/components/shared/sidebar";
import { StaleVersionDetector } from "@/components/shared/stale-version-detector";
import { StatusConfigProvider } from "@/components/shared/status-config-provider";
import { getAppUser } from "@/lib/auth/get-app-user";
import { shouldEnforceMfa } from "@/lib/auth/permissions";
import { getContadoresNav } from "@/lib/nav/contadores";
import { listAllStatuses } from "@/lib/status/queries";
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

  const [contadores, statuses] = await Promise.all([
    getContadoresNav(appUser.perfil, appUser.id, appUser.moduloParceiros),
    // Cache de 5 min (lib/status/queries). Se falhar, o provedor usa a configuração padrão.
    listAllStatuses().catch(() => []),
  ]);

  return (
    // data-app="crm": escopo dos tokens do CRM interno (plano de design, E2).
    // Os portais e o login não têm esse atributo e ficam como estão.
    <StatusConfigProvider
      statuses={statuses.map((s) => ({
        key: s.key,
        label: s.label,
        ordem: s.ordem,
        ativo: s.ativo,
        eTerminal: s.eTerminal,
      }))}
    >
    <div data-app="crm" className="flex min-h-dvh bg-background">
      {/* Sidebar fixa: acompanha a tela e rola por dentro, em vez de sumir
          quando a página rola. Opaca, em marfim (moldura). */}
      <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex h-12 shrink-0 items-center gap-2 px-4">
          <CrediosLogo size="md" />
          <span className="text-2xs font-medium uppercase tracking-wider text-gold-text">
            CRM
          </span>
        </div>
        <Sidebar
          perfil={appUser.perfil}
          moduloParceiros={appUser.moduloParceiros}
          contadores={contadores}
          className="flex-1"
        />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          user={{
            nome: appUser.nome,
            email: appUser.email,
            perfil: appUser.perfil,
            moduloParceiros: appUser.moduloParceiros,
          }}
          contadores={contadores}
        />
        <main className="flex-1 p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-6 md:pb-8 md:pt-5 2xl:px-8">
          {/* .page-shell: 1360 px; a página pede outra largura com <PageWidth> */}
          <div className="page-shell mx-auto w-full">
            {appUser.perfil === "marketing" ? (
              children
            ) : (
              <>
                <PendenciasReuniao>{children}</PendenciasReuniao>
                <MudarHorarioReuniao />
              </>
            )}
          </div>
        </main>
      </div>
      {/* A busca rápida vale para todos os perfis (marketing busca só por nome,
          regra em lib/leads/busca.ts). Antes o botão aparecia no cabeçalho do
          marketing e não abria nada. A navegação inferior segue só para quem
          atende leads. */}
      <CommandPaletteLoader perfil={appUser.perfil} />
      <AtalhosGlobais perfil={appUser.perfil} />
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
    </StatusConfigProvider>
  );
}
