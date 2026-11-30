import { useEffect } from "react";

/**
 * Migalha que lembra de onde o usuário veio (plano de design, 2.4.9).
 *
 * Minha mesa, Leads, Kanban, Sem dono, Em negociação e Parceiros gravam, ao
 * abrir, o próprio endereço (com filtros) e um rótulo. A ficha do lead lê e
 * mostra "Minha mesa /", "Leads /"… e volta para lá. Sem origem gravada, a ficha
 * mostra "Leads /".
 *
 * Fica no navegador (`sessionStorage`), nunca no banco. Tudo é à prova de falha:
 * modo privado, armazenamento bloqueado ou servidor (sem `window`) não quebram.
 *
 * Quem abre uma tela de origem chama `gravarOrigem("Minha mesa")` (ou o gancho
 * `useGravarOrigem("Minha mesa")` num componente de cliente).
 */

export type OrigemFicha = {
  /** "Minha mesa", "Leads", "Sem dono", "Em negociação", "Parceiros". */
  rotulo: string;
  /** Endereço com filtros ("/leads?status=novo"). Sempre interno. */
  href: string;
};

const CHAVE_ORIGEM = "crm:origem-ficha";
/** Última ficha aberta nesta origem: distingue "veio da lista" de "veio de outra ficha". */
const CHAVE_ULTIMA_FICHA = "crm:ultima-ficha";

export const ORIGEM_PADRAO: OrigemFicha = { rotulo: "Leads", href: "/leads" };

/** Só aceita caminho interno ("/leads…"); nunca "//host" nem URL completa. */
function hrefInterno(href: unknown): href is string {
  return typeof href === "string" && href.startsWith("/") && !href.startsWith("//");
}

function armazenamento(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Grava a origem. `href` padrão: o endereço atual (caminho + filtros). */
export function gravarOrigem(rotulo: string, href?: string): void {
  const s = armazenamento();
  if (!s) return;
  const alvo = href ?? `${window.location.pathname}${window.location.search}`;
  if (!hrefInterno(alvo)) return;
  try {
    s.setItem(CHAVE_ORIGEM, JSON.stringify({ rotulo, href: alvo } satisfies OrigemFicha));
    // Voltou a uma tela de origem: a próxima ficha é "a primeira" desta volta.
    s.removeItem(CHAVE_ULTIMA_FICHA);
  } catch {
    /* armazenamento cheio ou bloqueado: a migalha cai no padrão */
  }
}

/** Texto gravado da origem ("" se não houver): serve de snapshot para `useSyncExternalStore`. */
export function origemBruta(): string {
  const s = armazenamento();
  if (!s) return "";
  try {
    return s.getItem(CHAVE_ORIGEM) ?? "";
  } catch {
    return "";
  }
}

/** Interpreta o texto gravado; devolve `null` se estiver vazio ou adulterado. */
export function interpretarOrigem(bruto: string): OrigemFicha | null {
  if (!bruto) return null;
  try {
    const o = JSON.parse(bruto) as Partial<OrigemFicha>;
    if (typeof o.rotulo !== "string" || !o.rotulo.trim() || !hrefInterno(o.href)) return null;
    return { rotulo: o.rotulo, href: o.href };
  } catch {
    return null;
  }
}

/** Lê a origem gravada, ou `null` (use `ORIGEM_PADRAO`). */
export function lerOrigem(): OrigemFicha | null {
  return interpretarOrigem(origemBruta());
}

/** A ficha avisa que abriu: se a anterior for outra ficha, "voltar" não é o histórico. */
export function registrarFichaAberta(leadId: string): { veioDeOutraFicha: boolean } {
  const s = armazenamento();
  if (!s) return { veioDeOutraFicha: false };
  try {
    const anterior = s.getItem(CHAVE_ULTIMA_FICHA);
    s.setItem(CHAVE_ULTIMA_FICHA, leadId);
    return { veioDeOutraFicha: anterior != null && anterior !== leadId };
  } catch {
    return { veioDeOutraFicha: false };
  }
}

/** Gancho para as telas de origem (componente de cliente). */
export function useGravarOrigem(rotulo: string): void {
  useEffect(() => {
    gravarOrigem(rotulo);
  }, [rotulo]);
}
