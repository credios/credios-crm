// Abrir o WhatsApp a partir de uma ação que registra contato.
//
// Safari e alguns navegadores bloqueiam `window.open` depois de um `await`
// (a ativação do clique "vence"). Por isso a aba é aberta NA HORA, em branco,
// e só depois recebe o endereço — ou é fechada, se a ação falhar.

/** Endereço do WhatsApp com texto opcional (`https://wa.me/<número>?text=…`). */
export function urlWhatsapp(base: string | null, texto?: string | null): string | null {
  if (!base) return null;
  return texto ? `${base}?text=${encodeURIComponent(texto)}` : base;
}

/**
 * Roda `acao` (que registra o contato e devolve o endereço a abrir) e abre o
 * WhatsApp com o resultado. Devolve `true` se a ação deu certo.
 */
export async function abrirWhatsAposAcao(
  acao: () => Promise<string | null | undefined | false>,
): Promise<boolean> {
  const aba = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
  let url: string | null | undefined | false = null;
  try {
    url = await acao();
  } catch {
    url = false;
  }
  if (url === false) {
    aba?.close();
    return false;
  }
  if (url) {
    if (aba) aba.location.href = url;
    else window.open(url, "_blank", "noopener,noreferrer");
  } else {
    aba?.close();
  }
  return true;
}
