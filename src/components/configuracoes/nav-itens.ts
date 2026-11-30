/**
 * Navegação interna de Configurações (plano de design, 3.12): quatro grupos,
 * sem página-índice. Auditoria mora em "Equipe" e mantém o endereço `/audit`.
 * Dado puro, para a navegação e os testes usarem a mesma lista.
 */
export type ItemConfig = { href: string; label: string };
export type GrupoConfig = { rotulo: string; itens: ItemConfig[] };

export const CONFIG_GRUPOS: GrupoConfig[] = [
  {
    rotulo: "Equipe",
    itens: [
      { href: "/configuracoes/usuarios", label: "Usuários" },
      { href: "/audit", label: "Auditoria" },
    ],
  },
  {
    rotulo: "Funil",
    itens: [
      { href: "/configuracoes/status", label: "Status" },
      { href: "/configuracoes/roteamento", label: "Roteamento" },
      { href: "/configuracoes/cadencias", label: "Cadências" },
      { href: "/configuracoes/mensagens", label: "Mensagens" },
    ],
  },
  {
    rotulo: "Simulações",
    itens: [
      { href: "/configuracoes/simulacao", label: "Proposta (CGI)" },
      { href: "/configuracoes/simulacao-condominio", label: "Condomínio" },
    ],
  },
  {
    rotulo: "Integrações",
    itens: [
      { href: "/configuracoes/tracking", label: "Origens" },
      { href: "/configuracoes/google-ads", label: "Google Ads" },
      { href: "/configuracoes/whatsapp", label: "WhatsApp" },
    ],
  },
];

/** Endereço aberto por `/configuracoes` (a página-índice saiu). */
export const CONFIG_PAGINA_INICIAL = "/configuracoes/usuarios";

/** O item está ativo para este caminho? Casa o próprio endereço e os filhos. */
export function itemConfigAtivo(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
