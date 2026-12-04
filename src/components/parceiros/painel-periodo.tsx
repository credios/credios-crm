"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { ChipPeriodo } from "@/components/relatorios/filtros-ui";
import { Toolbar } from "@/components/shared/toolbar";

const PERIODOS = [
  { valor: "30d", rotulo: "Últimos 30 dias" },
  { valor: "90d", rotulo: "Últimos 90 dias" },
  { valor: "mes_atual", rotulo: "Mês atual" },
  { valor: "mes_anterior", rotulo: "Mês anterior" },
  { valor: "trimestre", rotulo: "Trimestre atual" },
  { valor: "ano", rotulo: "Ano atual" },
  { valor: "ultimos_12m", rotulo: "Últimos 12 meses" },
  { valor: "custom", rotulo: "Personalizado" },
];

/** Período do painel de parceiros (mesmos parâmetros dos relatórios). */
export function PainelPeriodo({ periodo, rotulo }: { periodo: string; rotulo: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, start] = useTransition();
  return (
    <Toolbar>
      <ChipPeriodo
        params={new URLSearchParams(params.toString())}
        navegar={(next) => {
          const qs = next.toString();
          start(() => router.replace(qs ? `${pathname}?${qs}` : pathname));
        }}
        opcoes={PERIODOS}
        atual={periodo}
        resumo={rotulo}
      />
    </Toolbar>
  );
}
