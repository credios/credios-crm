"use client";

import { useEffect, useRef, useState } from "react";

/** Copia e avisa por 4 segundos. Dentro do WhatsApp a cópia pode ser negada: quem chama diz o que fazer. */
export function useCopiar() {
  const [estado, setEstado] = useState<"" | "copiado" | "falhou">("");
  const relogio = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(relogio.current), []);

  async function copiar(texto: string): Promise<boolean> {
    clearTimeout(relogio.current);
    try {
      await navigator.clipboard.writeText(texto);
    } catch {
      setEstado("falhou");
      return false;
    }
    setEstado("copiado");
    relogio.current = setTimeout(() => setEstado(""), 4000);
    return true;
  }
  return { estado, copiar };
}
