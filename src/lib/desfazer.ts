import { toast } from "sonner";

/**
 * "Desfazer" para ações de um toque que encerram um lead ou registram contato
 * (plano de design, 2.4.8; decisão 31).
 *
 * A ação NÃO vai ao servidor na hora: fica pendente por 5 segundos. Enquanto
 * isso a tela mostra "<rótulo> · Desfazer" (o aviso dura 8 s). Desfazer cancela
 * a chamada — não existe "reverter" depois da gravação, que seria complicado
 * (cadência, Heloísa). Sair da página antes do prazo confirma a ação.
 *
 * Uso: `comDesfazer({ rotulo: "Lead encerrado", executar: () => fetch(...), aoDesfazer: () => reverteUI() })`
 */
export type OpcoesDesfazer = {
  /** Texto do aviso: "Lead encerrado", "Contato registrado". */
  rotulo: string;
  /** A ação de verdade (chamada ao servidor). Roda depois do prazo, ou ao sair da página. */
  executar: () => void | Promise<void>;
  /** A tela volta ao que era (reexibe a linha escondida). */
  aoDesfazer?: () => void;
  /** Prazo antes de enviar (padrão 5 s). */
  atrasoMs?: number;
};

export function comDesfazer({
  rotulo,
  executar,
  aoDesfazer,
  atrasoMs = 5000,
}: OpcoesDesfazer): void {
  let resolvido = false;

  function confirmar() {
    if (resolvido) return;
    resolvido = true;
    clearTimeout(timer);
    window.removeEventListener("pagehide", confirmar);
    void executar();
  }

  const timer = setTimeout(confirmar, atrasoMs);
  // Sair da página antes do prazo confirma (não perde a ação do usuário).
  window.addEventListener("pagehide", confirmar);

  toast(rotulo, {
    duration: 8000,
    action: {
      label: "Desfazer",
      onClick: () => {
        if (resolvido) return;
        resolvido = true;
        clearTimeout(timer);
        window.removeEventListener("pagehide", confirmar);
        aoDesfazer?.();
      },
    },
  });
}
