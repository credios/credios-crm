/**
 * Largura da página dentro do layout do CRM (`.page-shell`, em globals.css).
 *
 * - padrão (sem este componente): 1360 px — Minha mesa, ficha, relatórios;
 * - `full`: a tela toda — lista, kanban, tabelas;
 * - `form`: 760 px — formulários.
 *
 * Tem de ser filho DIRETO do que a página devolve (fragmento), porque o CSS
 * usa `:has(> [data-page-width])` no contêiner do layout.
 */
export function PageWidth({ width }: { width: "full" | "form" }) {
  return <span hidden data-page-width={width} />;
}
