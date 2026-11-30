/**
 * Regras dos atalhos de teclado do CRM (plano de design, 7.2).
 * Poucos e visíveis em uma lista (`?`). Letra solta só vale fora de campo de
 * texto e de diálogo: nunca dispara enquanto a pessoa digita.
 */

export type AtalhoDef = {
  teclas: string[];
  acao: string;
  /** Onde vale. */
  onde: "em qualquer tela" | "na ficha do lead" | "nas telas com busca";
};

export const ATALHOS: AtalhoDef[] = [
  { teclas: ["⌘", "K"], acao: "Busca rápida (Ctrl+K fora do Mac)", onde: "em qualquer tela" },
  { teclas: ["?"], acao: "Esta lista de atalhos", onde: "em qualquer tela" },
  { teclas: ["Esc"], acao: "Fechar diálogo ou painel", onde: "em qualquer tela" },
  { teclas: ["/"], acao: "Ir para a busca da tela", onde: "nas telas com busca" },
  { teclas: ["n"], acao: "Novo lead", onde: "em qualquer tela" },
  { teclas: ["c"], acao: "Registrar contato", onde: "na ficha do lead" },
  { teclas: ["s"], acao: "Mudar status", onde: "na ficha do lead" },
  { teclas: ["w"], acao: "Abrir o WhatsApp", onde: "na ficha do lead" },
  { teclas: ["1", "–", "4"], acao: "Trocar de aba", onde: "na ficha do lead" },
  { teclas: ["⌘", "↵"], acao: "Salvar o registro ou a anotação", onde: "na ficha do lead" },
];

export type ContextoTecla = {
  /** `event.key`. */
  tecla: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  /** O foco está num campo editável (input, textarea, select, contenteditable). */
  emCampo: boolean;
  /** Há um diálogo aberto. */
  dialogoAberto: boolean;
};

/** O atalho de letra deve ser ignorado neste contexto? */
export function atalhoIgnorado(c: ContextoTecla): boolean {
  if (c.ctrl || c.meta || c.alt) return true;
  if (c.emCampo) return true;
  if (c.dialogoAberto) return true;
  return false;
}

/** Tecla → ação, só para o que é letra/número solto. */
export type AcaoAtalho =
  | { tipo: "lista-atalhos" }
  | { tipo: "foco-busca" }
  | { tipo: "novo-lead" }
  | { tipo: "ficha"; alvo: "contato" | "status" | "whatsapp" }
  | { tipo: "aba"; indice: number };

export function acaoDaTecla(tecla: string, naFicha: boolean): AcaoAtalho | null {
  switch (tecla) {
    case "?":
      return { tipo: "lista-atalhos" };
    case "/":
      return { tipo: "foco-busca" };
    case "n":
      return { tipo: "novo-lead" };
    case "c":
      return naFicha ? { tipo: "ficha", alvo: "contato" } : null;
    case "s":
      return naFicha ? { tipo: "ficha", alvo: "status" } : null;
    case "w":
      return naFicha ? { tipo: "ficha", alvo: "whatsapp" } : null;
    case "1":
    case "2":
    case "3":
    case "4":
    case "5":
      return naFicha ? { tipo: "aba", indice: Number(tecla) - 1 } : null;
    default:
      return null;
  }
}

/** A rota é a ficha de um lead (`/leads/<id>`), e não `/leads/novo` nem `/leads/kanban`. */
export function ehFichaDeLead(pathname: string): boolean {
  const m = pathname.match(/^\/leads\/([^/]+)$/);
  return !!m && m[1] !== "novo" && m[1] !== "kanban";
}
