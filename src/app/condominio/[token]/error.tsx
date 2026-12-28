"use client";

import { useEffect } from "react";

import { CondominioFalhou } from "@/components/condominio-link/avisos";

export default function ErroCondominio({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error("[condominio] erro:", error);
  }, [error]);

  return <CondominioFalhou onTentar={() => unstable_retry()} />;
}
