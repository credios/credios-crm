import type { Metadata } from "next";

import { CondominioIndisponivel } from "@/components/condominio-link/avisos";

export const metadata: Metadata = {
  title: "Simulação de crédito · Credios",
  description: "Simulação de crédito para condomínios.",
  referrer: "no-referrer",
};

export default function CondominioNaoEncontrado() {
  return <CondominioIndisponivel />;
}
