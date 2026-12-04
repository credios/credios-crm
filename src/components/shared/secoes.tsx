import "server-only";

import { getAppUser } from "@/lib/auth/get-app-user";
import type { Perfil } from "@/lib/auth/types";
import { getContadoresNav, type ContadoresNav } from "@/lib/nav/contadores";

import {
  SECOES_LEADS,
  SECOES_RELATORIOS,
  type SecaoDef,
} from "./nav-config";
import { SectionTabs, type SecaoItem } from "./section-tabs";

function montar(
  defs: SecaoDef[],
  perfil: Perfil,
  contadores: ContadoresNav,
): SecaoItem[] {
  return defs
    .filter((d) => d.perfis.includes(perfil))
    .map((d) => ({
      href: d.href,
      label: d.label,
      matches: d.matches,
      count: d.contador ? contadores[d.contador] : undefined,
      oculto: d.soComContador && !(d.contador && contadores[d.contador] > 0),
    }))
    .filter((d) => !d.oculto)
    .map(({ href, label, matches, count }) => ({ href, label, matches, count }));
}

/**
 * Abas da área "Leads": Pipeline · Sem dono · Em negociação · Duplicidades.
 * Perfil com uma seção só (marketing) não mostra a barra.
 */
export async function LeadsSections() {
  const user = await getAppUser();
  if (!user) return null;
  const contadores = await getContadoresNav(user.perfil, user.id);
  const itens = montar(SECOES_LEADS, user.perfil, contadores);
  if (itens.length <= 1) return null;
  return <SectionTabs itens={itens} />;
}

/** Abas da área "Relatórios": Operação · Executivo · Atividades · Google Ads. */
export async function RelatoriosSections() {
  const user = await getAppUser();
  if (!user) return null;
  const itens = montar(
    SECOES_RELATORIOS,
    user.perfil,
    { semDono: 0, emNegociacao: 0, duplicidades: 0, parceiros: 0 },
  );
  if (itens.length <= 1) return null;
  return <SectionTabs itens={itens} />;
}
