import {
  Flame,
  PieChart,
  Settings,
  TrendingUp,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { Perfil } from "@/lib/auth/types";

/**
 * Menu do CRM (plano de design, seção 6.1): 6 itens para o admin, 5 para o
 * gerente, 4 para o consultor e 2 para o marketing. As telas que eram itens
 * próprios viraram seções de "Leads", "Relatórios" e "Configurações" — os
 * endereços não mudaram (ver `SECOES_LEADS` e `SECOES_RELATORIOS`).
 */

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Visível apenas pra admin. */
  adminOnly?: boolean;
  /** Oculto pra perfil 'consultor' (ex: relatórios gerenciais). */
  hideForConsultor?: boolean;
  /** Oculto pra perfil 'marketing' (ex: minha mesa, que assume operação). */
  hideForMarketing?: boolean;
  /** Se true, ativa quando pathname === href (não startsWith). */
  exact?: boolean;
  /**
   * Outros endereços que mantêm o item ativo. "Leads" fica ativo em
   * `/admin/leads-novos`, `/negociacoes` etc., que são suas seções.
   */
  matches?: string[];
  /** Só aparece para quem tem o módulo de parceiros (admin e gerente sempre). */
  requerModuloParceiros?: boolean;
  /** Contador à direita do rótulo (vem de `getContadoresNav`). */
  contador?: "semDono" | "parceiros";
  /**
   * Segundo número, em âmbar, com ícone: conversas do WhatsApp esperando
   * resposta (só o admin tem esse contador maior que zero).
   */
  alertaWhatsapp?: boolean;
};

export type NavEntry = NavItem | { divider: true };

export const NAV_ENTRIES: NavEntry[] = [
  // Minha mesa é a home — fila priorizada do dia. Marketing não atende
  // leads, então não tem mesa.
  {
    href: "/minha-mesa",
    label: "Minha mesa",
    icon: Flame,
    hideForMarketing: true,
  },
  {
    href: "/leads",
    label: "Leads",
    icon: Users,
    matches: [
      "/leads",
      "/admin/leads-novos",
      "/negociacoes",
      "/duplicidades",
      "/admin/whatsapp",
    ],
    contador: "semDono",
    alertaWhatsapp: true,
  },
  {
    href: "/parceiros",
    label: "Parceiros",
    icon: UserPlus,
    hideForMarketing: true,
    requerModuloParceiros: true,
    contador: "parceiros",
  },
  // Marketing não tem carteira própria: a tela é de quem atende leads.
  {
    href: "/meu-desempenho",
    label: "Meu desempenho",
    icon: TrendingUp,
    hideForMarketing: true,
    matches: ["/meu-desempenho", "/admin/consultores"],
  },
  { divider: true },
  {
    href: "/relatorios",
    label: "Relatórios",
    icon: PieChart,
    hideForConsultor: true,
    matches: [
      "/relatorios",
      "/admin/painel-executivo",
      "/atividades",
    ],
  },
  {
    href: "/configuracoes",
    label: "Configurações",
    icon: Settings,
    adminOnly: true,
    matches: ["/configuracoes", "/audit"],
  },
];

/** Filtra o menu pelo perfil. Divisor só fica entre dois blocos com itens. */
export function entradasDoMenu(
  perfil: Perfil,
  opcoes: { moduloParceiros?: boolean } = {},
): NavEntry[] {
  const isAdmin = perfil === "admin";
  const comModulo = isAdmin || perfil === "gerente" || opcoes.moduloParceiros === true;
  const visiveis = NAV_ENTRIES.filter((e) => {
    if ("divider" in e) return true;
    return (
      (!e.adminOnly || isAdmin) &&
      (!e.requerModuloParceiros || comModulo) &&
      !(perfil === "consultor" && e.hideForConsultor) &&
      !(perfil === "marketing" && e.hideForMarketing)
    );
  });
  // Tira divisor no começo, no fim ou repetido.
  return visiveis.filter((e, i, arr) => {
    if (!("divider" in e)) return true;
    const antes = arr[i - 1];
    const depois = arr[i + 1];
    return !!antes && !("divider" in antes) && !!depois && !("divider" in depois);
  });
}

/** O item está ativo para este caminho? */
export function itemAtivo(pathname: string, item: NavItem): boolean {
  const alvos = item.matches ?? [item.href];
  return alvos.some((href) =>
    item.exact && !item.matches
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`),
  );
}

// ---------------------------------------------------------------------------
// Seções (abas no topo das áreas "Leads" e "Relatórios")
// ---------------------------------------------------------------------------

export type SecaoDef = {
  /** Endereço da aba. */
  href: string;
  label: string;
  /** Caminhos que a deixam ativa (padrão: o próprio `href`). */
  matches?: string[];
  /** Quem vê. */
  perfis: Perfil[];
  /** Contador (de `getContadoresNav`) mostrado depois do rótulo. */
  contador?: "semDono" | "emNegociacao" | "duplicidades" | "whatsapp";
  /** Só aparece quando o contador é maior que zero. */
  soComContador?: boolean;
};

export const SECOES_LEADS: SecaoDef[] = [
  {
    href: "/leads",
    label: "Pipeline",
    matches: ["/leads"],
    perfis: ["admin", "gerente", "consultor", "marketing"],
  },
  {
    href: "/admin/leads-novos",
    label: "Sem dono",
    perfis: ["admin"],
    contador: "semDono",
  },
  {
    href: "/negociacoes",
    label: "Em negociação",
    perfis: ["admin", "gerente", "consultor"],
    contador: "emNegociacao",
  },
  {
    href: "/duplicidades",
    label: "Duplicidades",
    perfis: ["admin", "gerente"],
    contador: "duplicidades",
    soComContador: true,
  },
  {
    // Caixa de entrada do WhatsApp da Credios (só admin, 04/12/2026). O número
    // é de conversas esperando resposta.
    href: "/admin/whatsapp",
    label: "WhatsApp",
    perfis: ["admin"],
    contador: "whatsapp",
  },
];

export const SECOES_RELATORIOS: SecaoDef[] = [
  {
    href: "/relatorios",
    label: "Operação",
    // `/relatorios/google-ads` tem aba própria.
    matches: ["/relatorios"],
    perfis: ["admin", "gerente", "marketing"],
  },
  {
    href: "/admin/painel-executivo",
    label: "Executivo",
    perfis: ["admin"],
  },
  {
    href: "/atividades",
    label: "Atividades",
    perfis: ["admin", "gerente"],
  },
  {
    href: "/relatorios/google-ads",
    label: "Google Ads",
    perfis: ["admin", "gerente", "marketing"],
  },
];

// ---------------------------------------------------------------------------
// Destinos da busca rápida ("Ir para" e "Ações")
// ---------------------------------------------------------------------------

export type Destino = {
  href: string;
  label: string;
  /** Quem vê. */
  perfis: Perfil[];
  /** Palavras extras para a busca achar o destino. */
  palavras?: string;
  /** Aparece na lista aberta, sem digitar (os demais só ao buscar). */
  destaque?: boolean;
};

const TODOS: Perfil[] = ["admin", "gerente", "consultor", "marketing"];
const ATENDEM: Perfil[] = ["admin", "gerente", "consultor"];

export const DESTINOS: Destino[] = [
  { href: "/minha-mesa", label: "Minha mesa", perfis: ATENDEM, destaque: true },
  { href: "/leads", label: "Leads", perfis: TODOS, destaque: true, palavras: "lista pipeline" },
  { href: "/leads/kanban", label: "Kanban", perfis: TODOS, destaque: true, palavras: "quadro funil" },
  { href: "/admin/leads-novos", label: "Sem dono", perfis: ["admin"], destaque: true, palavras: "triagem leads novos pool" },
  { href: "/negociacoes", label: "Em negociação", perfis: ATENDEM, palavras: "negociacoes bancos" },
  { href: "/duplicidades", label: "Duplicidades", perfis: ["admin", "gerente"], palavras: "cpf repetido" },
  { href: "/admin/whatsapp", label: "WhatsApp", perfis: ["admin"], destaque: true, palavras: "conversas mensagens caixa de entrada responder" },
  { href: "/parceiros", label: "Parceiros", perfis: ATENDEM, destaque: true },
  { href: "/parceiros/comissoes", label: "Comissões de parceiros", perfis: ["admin"] },
  { href: "/meu-desempenho", label: "Meu desempenho", perfis: ATENDEM, palavras: "metas carteira" },
  { href: "/admin/consultores", label: "Consultores", perfis: ["admin"], palavras: "equipe carteira" },
  { href: "/relatorios", label: "Relatórios", perfis: ["admin", "gerente", "marketing"], destaque: true, palavras: "operação dashboard" },
  { href: "/admin/painel-executivo", label: "Painel executivo", perfis: ["admin"] },
  { href: "/atividades", label: "Atividades", perfis: ["admin", "gerente"] },
  { href: "/relatorios/google-ads", label: "Google Ads (relatório)", perfis: ["admin", "gerente", "marketing"], palavras: "auditoria gclid" },
  { href: "/configuracoes/usuarios", label: "Configurações · Usuários", perfis: ["admin"], palavras: "convidar perfis" },
  { href: "/configuracoes/status", label: "Configurações · Status do funil", perfis: ["admin"] },
  { href: "/configuracoes/roteamento", label: "Configurações · Roteamento", perfis: ["admin"], palavras: "regras distribuição" },
  { href: "/configuracoes/cadencias", label: "Configurações · Cadências", perfis: ["admin"], palavras: "follow-up playbook" },
  { href: "/configuracoes/mensagens", label: "Configurações · Mensagens prontas", perfis: ["admin"], palavras: "templates" },
  { href: "/configuracoes/simulacao", label: "Configurações · Proposta (CGI)", perfis: ["admin"], palavras: "simulação faixas" },
  { href: "/configuracoes/simulacao-condominio", label: "Configurações · Condomínio", perfis: ["admin"], palavras: "simulação" },
  { href: "/configuracoes/tracking", label: "Configurações · Origens", perfis: ["admin"], palavras: "tracking fontes canais" },
  { href: "/configuracoes/google-ads", label: "Configurações · Google Ads", perfis: ["admin"], palavras: "conversões" },
  { href: "/configuracoes/whatsapp", label: "Configurações · WhatsApp", perfis: ["admin"], palavras: "heloísa saúde" },
  { href: "/audit", label: "Auditoria", perfis: ["admin"], palavras: "log" },
  { href: "/perfil", label: "Meu perfil", perfis: TODOS, palavras: "senha tema densidade" },
];

export const ACOES: Destino[] = [
  { href: "/leads/novo", label: "Novo lead", perfis: ["admin", "gerente", "consultor"] },
  {
    href: "/leads/novo?produto=CONDOMINIO",
    label: "Novo lead de condomínio",
    perfis: ["admin", "gerente", "consultor"],
  },
  { href: "/parceiros/novo", label: "Novo parceiro", perfis: ["admin"] },
];

export type SimpleNavMeta = {
  title: string;
  description?: string;
};
