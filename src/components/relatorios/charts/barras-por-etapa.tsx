"use client";

import { StatusBadge } from "@/components/leads/status-badge";
import { useStatusConfig } from "@/components/shared/status-config-provider";
import { Money } from "@/components/shared/money";
import { ordenarPorEtapa } from "@/lib/reports/etapas";

import { corDaEtapa } from "./theme";

export type LinhaEtapa = {
  status: string;
  leads: number;
  valorCentavos: number;
};

/**
 * Uma barra por etapa do funil, na ordem que o admin configurou: o nome da
 * etapa (ícone + nome, igual ao resto do CRM), a barra e, à direita, quantos
 * leads e quanto em reais. A barra mede leads ou reais, conforme `escala`.
 */
export function BarrasPorEtapa({
  linhas,
  escala,
  mostrarValor = true,
}: {
  linhas: LinhaEtapa[];
  escala: "leads" | "valor";
  /** Marketing e gerente não veem R$ liberado, mas veem o buscado; quem não vê nada passa false. */
  mostrarValor?: boolean;
}) {
  const statuses = useStatusConfig();
  const ordenadas = ordenarPorEtapa(linhas, statuses);
  const medida = (l: LinhaEtapa) => (escala === "valor" ? l.valorCentavos : l.leads);
  const maximo = Math.max(...ordenadas.map(medida), 1);
  const encerrados = new Set(statuses.filter((s) => s.eTerminal).map((s) => s.key));

  return (
    <ul className="space-y-2">
      {ordenadas.map((l) => (
        <li
          key={l.status}
          className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] items-center gap-3"
        >
          <StatusBadge status={l.status} />
          <span className="h-5 min-w-0">
            <span
              className="block h-full rounded-r-[3px]"
              style={{
                width: `${Math.max((medida(l) / maximo) * 100, medida(l) > 0 ? 1.5 : 0)}%`,
                background: corDaEtapa(l.status, encerrados),
              }}
            />
          </span>
          <span className="text-right text-sm tabular-nums text-fg-primary">
            <span className="font-medium">{l.leads.toLocaleString("pt-BR")}</span>
            {mostrarValor && (
              <span className="text-fg-tertiary">
                {" · "}
                <Money centavos={l.valorCentavos} />
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
