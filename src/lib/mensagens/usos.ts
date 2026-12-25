// Em quais tarefas cada mensagem pronta é usada. O editor mostra, e a exclusão é
// recusada enquanto alguma tarefa depender dela. Puro.

import type { CadenciaStatus } from "@/lib/cadencia/tipos";

import { ehSugeridaPeloCrm } from "./sugestao";

export type UsoDaMensagem = { status: string; tarefa: number; ligada: boolean };

type Cadencia = Pick<CadenciaStatus, "statusKey" | "passos" | "ativa">;

export function usosDaMensagem(id: string, cadencias: Cadencia[]): UsoDaMensagem[] {
  return cadencias.flatMap((c) =>
    c.passos.flatMap((p, i) =>
      p.templateId === id ? [{ status: c.statusKey, tarefa: i + 1, ligada: c.ativa }] : [],
    ),
  );
}

/** Por que não dá para excluir. Null = pode. */
export function motivoParaNaoExcluir(
  id: string,
  cadencias: Cadencia[],
  nomeDaEtapa: (status: string) => string,
): string | null {
  const [uso] = usosDaMensagem(id, cadencias);
  if (uso) {
    return `Esta mensagem é da ${uso.tarefa}ª tarefa de “${nomeDaEtapa(uso.status)}”. Escolha outra em Cadências antes de excluir.`;
  }
  if (ehSugeridaPeloCrm(id)) {
    return "O CRM sugere esta mensagem sozinho na ficha do lead. Para tirá-la de uso, desative.";
  }
  return null;
}
