import type { ReactNode } from "react";

/**
 * Rodapé fixo de formulário de página (plano de design, 5.13): "Cancelar" e a
 * ação principal à direita, sempre à vista. No celular sobe acima da
 * navegação inferior (56 px).
 */
export function FormFooter({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-8 flex items-center justify-end gap-2 border-t border-line bg-background px-4 py-3 md:bottom-0 md:mx-0 md:px-0">
      {children}
    </div>
  );
}
