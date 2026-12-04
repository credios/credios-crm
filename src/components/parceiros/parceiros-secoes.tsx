import { SectionTabs } from "@/components/shared/section-tabs";

/** Abas do módulo para admin e gerente: Parceiros · Painel · Configurações. */
export function ParceirosSecoes({ gestor, admin = false }: { gestor: boolean; admin?: boolean }) {
  if (!gestor) return null;
  return (
    <SectionTabs
      className="mb-4"
      itens={[
        { href: "/parceiros", label: "Parceiros" },
        { href: "/parceiros/painel", label: "Painel" },
        ...(admin ? [{ href: "/parceiros/configuracoes", label: "Configurações" }] : []),
      ]}
    />
  );
}
