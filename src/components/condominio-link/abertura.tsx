"use client";

import { useEffect } from "react";

/** Avisa que uma pessoa abriu a página. Pelo navegador: a prévia do WhatsApp não executa script. */
export function Abertura({ token }: { token: string }) {
  useEffect(() => {
    fetch(`/api/public/condominio/${token}/aberto`, { method: "POST", keepalive: true }).catch(() => {});
  }, [token]);
  return null;
}
