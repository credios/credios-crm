// Quem o encerramento automático (cron `cadencia-gc`) pode encerrar. Puro:
// tests/cadencia-coletor.test.ts. Na dúvida, não encerra: o consultor decide.

import { ETAPAS_DE_ANALISE } from "@/lib/mensagens/sugestao";

import type { CadenciaStatus } from "./tipos";

/** Dias com a tarefa "decidir" vencida, sem ninguém decidir. */
export const DIAS_IGNORADO = 7;
/** Com contato mais recente que isso, o cliente está em atendimento. */
export const DIAS_SEM_CONTATO_PARA_ENCERRAR = 7;

/**
 * Antes deste dia o cron só registra quem encerraria. A fila recomeçou em
 * 05/01/2027 com 5 clientes por dia; as primeiras decisões vencem no fim do mês.
 */
export const ENCERRA_A_PARTIR_DE = new Date("2027-02-01T00:00:00-03:00");

const DIA_MS = 86_400_000;

export type EtapaComDecisao = { status: string; produto: string; passo: number };

/**
 * Onde a tarefa "decidir" está em cada cadência ligada. Análise e negociação
 * ficam de fora mesmo que alguém crie uma: quem espera o banco nunca é encerrado
 * sozinho.
 */
export function etapasComDecisao(cadencias: CadenciaStatus[]): EtapaComDecisao[] {
  return cadencias
    .filter((c) => c.ativa && !ETAPAS_DE_ANALISE.includes(c.statusKey))
    .flatMap((c) =>
      c.passos.flatMap((p, passo) =>
        p.tipo === "decisao" ? [{ status: c.statusKey, produto: c.produto, passo }] : [],
      ),
    );
}

export type Candidato = {
  cadenciaProximaEm: Date | null;
  ultimoContato: Date | null;
  /** Reunião marcada para depois de agora. */
  reuniaoFutura: boolean;
  /** Reunião que passou e ninguém disse se aconteceu. */
  reuniaoSemRegistro: boolean;
  /** O cliente escreveu por último, ou espera um contato combinado. */
  esperandoResposta: boolean;
};

export function podeEncerrarSozinho(c: Candidato, agora: Date): boolean {
  if (!c.cadenciaProximaEm) return false;
  if (c.reuniaoFutura || c.reuniaoSemRegistro || c.esperandoResposta) return false;
  const ha = (d: Date) => (agora.getTime() - d.getTime()) / DIA_MS;
  if (ha(c.cadenciaProximaEm) < DIAS_IGNORADO) return false;
  return !c.ultimoContato || ha(c.ultimoContato) >= DIAS_SEM_CONTATO_PARA_ENCERRAR;
}
