// O que a tela faz com uma reunião sem registro: regra pura + a memória do
// navegador (adiamentos da janela e saída da pausa). Testes: tests/reuniao-desfecho.test.ts.

import { SAIDA_MIN, type NivelPendencia } from "./desfecho";

export const ADIAMENTOS_MAX = 3;
const ADIAR_MS = 15 * 60_000;

export type MemoriaDaReuniao = {
  adiamentos: number;
  /** A janela não abre sozinha antes disso (ms). */
  adiadaAte: number;
  /** A pausa não volta antes disso (ms). */
  saidaAte: number;
};
const VAZIA: MemoriaDaReuniao = { adiamentos: 0, adiadaAte: 0, saidaAte: 0 };

export function telaDaPendencia(e: {
  nivel: NivelPendencia;
  trava: boolean;
  outraReuniaoPerto: boolean;
  naFichaDoCliente: boolean;
  /** Acabou de abrir esta tela. */
  chegando: boolean;
  digitando: boolean;
  memoria: MemoriaDaReuniao;
  agora: number;
}): "nada" | "janela" | "pausa" {
  if (!e.trava || e.outraReuniaoPerto || e.naFichaDoCliente || e.digitando) return "nada";
  if (e.nivel === "travado") return e.agora < e.memoria.saidaAte ? "nada" : "pausa";
  if (e.nivel === "urgente" && e.chegando && e.agora >= e.memoria.adiadaAte) return "janela";
  return "nada";
}

const chave = (id: string) => `crm:reuniao:${id}:tela`;

export function lerMemoria(id: string): MemoriaDaReuniao {
  try {
    return { ...VAZIA, ...(JSON.parse(window.localStorage.getItem(chave(id)) ?? "{}") as Partial<MemoriaDaReuniao>) };
  } catch {
    return VAZIA;
  }
}
function guardar(id: string, m: MemoriaDaReuniao) {
  try {
    window.localStorage.setItem(chave(id), JSON.stringify(m));
  } catch {
    // Sem armazenamento: a janela só volta mais vezes.
  }
}

/** "Lembrar em 15 minutos", até três vezes; depois a janela abre a cada tela. */
export function adiar(id: string, agora = Date.now()): void {
  const m = lerMemoria(id);
  if (m.adiamentos >= ADIAMENTOS_MAX) return;
  guardar(id, { ...m, adiamentos: m.adiamentos + 1, adiadaAte: agora + ADIAR_MS });
}

export function sairPorUmTempo(id: string, agora = Date.now()): void {
  guardar(id, { ...lerMemoria(id), saidaAte: agora + SAIDA_MIN * 60_000 });
}
