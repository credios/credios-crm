"use client";

import { createContext, useContext, type ReactNode } from "react";

import { STATUS_PADRAO, type StatusRef } from "@/lib/status/visual";

const StatusConfigContext = createContext<StatusRef[]>(STATUS_PADRAO);

/**
 * Entrega a configuração de status do admin (nomes, ordem, terminal) a todo o
 * CRM. Antes o nome vinha ora da configuração, ora de uma lista fixa
 * (`STATUS_LEAD_LABEL`, em 13 arquivos): renomear um status em Configurações
 * mudava só metade da interface.
 */
export function StatusConfigProvider({
  statuses,
  children,
}: {
  statuses: StatusRef[];
  children: ReactNode;
}) {
  return (
    <StatusConfigContext.Provider value={statuses.length > 0 ? statuses : STATUS_PADRAO}>
      {children}
    </StatusConfigContext.Provider>
  );
}

export function useStatusConfig(): StatusRef[] {
  return useContext(StatusConfigContext);
}
