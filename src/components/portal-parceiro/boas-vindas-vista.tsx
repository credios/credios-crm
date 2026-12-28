"use client";

import { useEffect } from "react";

/**
 * Marca que o parceiro viu as boas-vindas. É o navegador que avisa, e não a
 * renderização: o Next pré-carrega páginas que a pessoa nem chegou a abrir.
 */
export function BoasVindasVista() {
  useEffect(() => {
    void fetch("/api/portal-parceiro/boas-vindas", { method: "POST", keepalive: true }).catch(() => {});
  }, []);
  return null;
}
