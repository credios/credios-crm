import type { Perfil } from "@/lib/auth/types";
import type { ContadoresNav } from "@/lib/nav/contadores";

import { CommandPaletteTrigger } from "./command-palette-trigger";
import { CrediosLogo } from "./credios-logo";
import { MobileNav } from "./mobile-nav";
import { NotificationsBellLazy } from "./notifications-bell-lazy";
import { UserMenu } from "./user-menu";

type Props = {
  user: {
    nome: string;
    email: string;
    perfil: Perfil;
    moduloParceiros?: boolean;
  };
  contadores?: ContadoresNav;
};

/**
 * Cabeçalho do app: 48 px, opaco, fixo no topo. Busca à esquerda (alinhada ao
 * começo do conteúdo), sino e avatar à direita. Nome e perfil ficam dentro do
 * menu do avatar, não escritos no cabeçalho.
 */
export function Header({ user, contadores }: Props) {
  // Marketing busca lead por nome como os demais perfis. O sino de notificações
  // continua fora: alertas de SLA e leads novos são operacionais (as APIs por
  // trás dele bloqueiam marketing).
  const showNotificacoes = user.perfil !== "marketing";
  return (
    <header className="sticky top-0 z-30 border-b border-line-subtle bg-surface-page">
      <div className="flex h-12 items-center gap-2 px-4 lg:px-6">
        <MobileNav
          perfil={user.perfil}
          moduloParceiros={user.moduloParceiros}
          contadores={contadores}
        />
        <div className="flex items-center gap-2 md:hidden">
          <CrediosLogo size="sm" />
          <span className="text-2xs font-medium uppercase tracking-wider text-gold-text">
            CRM
          </span>
        </div>
        <div className="hidden w-80 md:block">
          <CommandPaletteTrigger />
        </div>
        <div className="flex-1" />
        {showNotificacoes && <NotificationsBellLazy />}
        <UserMenu user={user} />
      </div>
    </header>
  );
}
