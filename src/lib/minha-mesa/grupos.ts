// Lógica PURA da fila da Minha mesa (plano de design, 2.4.2 e 3.3; decisões 24 a
// 27 e 38): em qual grupo cada item cai (Agora, Hoje ou Decidir), o texto do
// motivo, o envelhecimento e a contagem real. Sem acesso a banco, para poder
// ser testada (tests/mesa-grupos.test.ts) e importada por componentes de cliente.

import { toYmdInBrt } from "@/lib/datetime/brt";
import { dentroHorarioComercial, DIAS_SEM_EXPEDIENTE, feriadosNacionais } from "@/lib/horario-comercial";
import { ehPerfilA } from "@/lib/leads/perfil";
import type { MensagemDaAcao } from "@/lib/mensagens/tipos";
import { tituloPromessa } from "@/lib/promessas/hora";
import { rotuloMotivo } from "@/lib/promessas/regras";

// ============================================================================
// Constantes de negócio
// ============================================================================

export type GrupoMesa = "agora" | "hoje" | "decidir";

export const GRUPOS: readonly GrupoMesa[] = ["agora", "hoje", "decidir"];

export const GRUPO_TITULO: Record<GrupoMesa, string> = {
  agora: "Agora",
  hoje: "Hoje",
  decidir: "Decidir",
};

/** Decisão 38: "sem contato" e "esfriando" valem 5 dias em todo lugar da mesa. */
export const DIAS_SEM_CONTATO = 5;

/** Decisão 26: primeiro contato atrasado há mais de 2 dias úteis vira decisão. */
export const LIMITE_DIAS_UTEIS_PRIMEIRO_CONTATO = 2;

/** Decisão 26: reunião sem desfecho há mais de 7 dias vira decisão. */
export const LIMITE_DIAS_REUNIAO_SEM_DESFECHO = 7;

/**
 * Passo de cadência atrasado há 7 dias ou mais, com o cliente sem contato há
 * pelo menos `DIAS_SEM_CONTATO`, já não é "o que fazer hoje": a cadência parou
 * e a pergunta é "ainda vale?". Sai de Hoje e entra na faxina (Decidir), com
 * Manter/Encerrar e a dose de 20 por dia. Em produção, 94% dos passos vencidos
 * estavam nessa situação (64 deles com mais de 30 dias de atraso).
 */
export const DIAS_CADENCIA_PARADA = 7;

/** Prazo do primeiro contato, em minutos de horário comercial. */
export const PRAZO_PRIMEIRO_CONTATO_MIN = 30;
/** Perfil A: o primeiro toque humano vale em 15 minutos do aviso (CLAUDE.md §17). */
export const PRAZO_PRIMEIRO_CONTATO_PERFIL_A_MIN = 15;

export const ALTO_VALOR_CENTAVOS = 30_000_000; // R$ 300.000

/** Quantas linhas de cada grupo chegam ao navegador (o total real vai à parte). */
export const LIMITE_ITENS_POR_GRUPO = 100;

/** Quantas linhas cada grupo mostra antes de "ver todos". */
export const ITENS_VISIVEIS_POR_GRUPO = 5;

const MIN_DIA = 24 * 60;
const DIA_MS = MIN_DIA * 60_000;

// ============================================================================
// Tipos da fila
// ============================================================================

export type FilaItemTipo =
  | "promessa"
  | "respondeu"
  | "reuniao_sem_desfecho"
  | "sla_estourado"
  | "docs_novos"
  | "cadencia"
  | "novo_hoje"
  | "dar_noticia"
  | "alto_valor_parado"
  | "faxina";

/** Cor do motivo: vermelho = atrasado, âmbar = atenção, secundário = o resto. */
export type TomMotivo = "atrasado" | "atencao" | "normal";

/** Ação executável da linha (cadência, desfecho de reunião, contato direto). */
export type FilaAcao =
  | {
      tipo: "mensagem" | "ligacao" | "decisao";
      passoIdx: number;
      totalPassos: number;
      passoTitulo: string;
      energia: string | null;
      atrasoDias: number;
    }
  | { tipo: "desfecho_reuniao"; reuniaoId: string; quando: string }
  | { tipo: "revisar_docs"; quantidade: number }
  /** O cliente ouviu que alguém falaria com ele até uma hora. */
  | { tipo: "promessa" }
  /** O cliente escreveu por último e ninguém respondeu. */
  | { tipo: "respondeu" }
  /** Contato de 1 toque fora da cadência: toda linha da fila tem uma ação
   *  concreta — nunca só um aviso. */
  | { tipo: "contato_direto"; canal: "whatsapp" | "ligacao" }
  | { tipo: "faxina"; diasParado: number };

export type UltimoRegistro = {
  /** Texto de uma linha: o conteúdo registrado ou o nome do tipo ("Ligação"). */
  texto: string;
  /** ISO. */
  quando: string;
};

export type FilaItem = {
  /**
   * Identidade da linha: o lead e o que está sendo cobrado. A tela esconde por
   * ela a linha resolvida, sem esconder o que chegar depois do mesmo cliente.
   */
  chave: string;
  leadId: string;
  leadNome: string;
  whatsapp: string | null;
  status: string;
  produto: string;
  origem: string | null;
  cidade: string | null;
  estado: string | null;
  valorCreditoCentavos: number | null;
  /** Perfil do lead para a etiqueta (AA, A ou B). */
  perfil?: string | null;
  grupo: GrupoMesa;
  /** Texto de gente: "1º contato atrasado há 40 min". */
  motivo: string;
  motivoTipo: FilaItemTipo;
  tom: TomMotivo;
  /** 0..100 — maior é mais urgente, dentro do grupo. */
  score: number;
  /** Instrução curta que acompanha o motivo ("Apresente-se como o consultor do caso."). */
  instrucao: string | null;
  acao: FilaAcao;
  /**
   * A mensagem desta linha, já com os dados do cliente: a que vai ser enviada, a
   * de apoio da ligação ou a despedida opcional do fim da etapa.
   */
  mensagem: MensagemDaAcao | null;
  /** `chaveDaTarefa`: aba velha não conclui a tarefa seguinte. */
  tarefa: string | null;
  ultimoRegistro: UltimoRegistro | null;
};

export type GrupoFila = {
  /** Contagem real, não o teto de linhas enviadas. */
  total: number;
  /** Quantos dos itens estão com prazo estourado (ponto vermelho em "Agora"). */
  atrasados: number;
  /** Até `LIMITE_ITENS_POR_GRUPO` linhas, na ordem de prioridade. */
  itens: FilaItem[];
};

// ============================================================================
// Calendário: dias úteis e minutos de horário comercial (BRT)
// ============================================================================

function ymdMaisUmDia(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Segunda a sexta, fora dos feriados nacionais e dos dias sem expediente. `ymd` = YYYY-MM-DD no BRT. */
export function ehDiaUtil(ymd: string): boolean {
  const dow = new Date(`${ymd}T12:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return !feriadosNacionais(Number(ymd.slice(0, 4))).has(ymd) && !DIAS_SEM_EXPEDIENTE.has(ymd);
}

/**
 * Dias úteis que se passaram desde `desde` até `ate`: conta os dias úteis
 * depois do dia de `desde`, até o dia de `ate` (inclusive), no BRT. Lead que
 * chegou na sexta às 17h tem 1 dia útil na segunda, 2 na terça e 3 na quarta —
 * "mais de 2 dias úteis" é a quarta em diante.
 */
export function diasUteisEntre(desde: Date, ate: Date): number {
  const ini = toYmdInBrt(desde);
  const fim = toYmdInBrt(ate);
  if (fim <= ini) return 0;
  let n = 0;
  let cur = ini;
  for (let guarda = 0; guarda < 2000 && cur < fim; guarda++) {
    cur = ymdMaisUmDia(cur);
    if (ehDiaUtil(cur)) n++;
  }
  return n;
}

/** O primeiro contato passou do ponto: deixou de ser urgência e virou decisão. */
export const primeiroContatoEnvelheceu = (atribuidoEm: Date, agora: Date): boolean =>
  diasUteisEntre(atribuidoEm, agora) > LIMITE_DIAS_UTEIS_PRIMEIRO_CONTATO;

/**
 * Minutos de horário comercial (08:00–18:00 BRT, dias úteis) entre `desde` e
 * `ate`. Mesma regra de `minutosUteisEntre`, mas conta por dia, não por minuto.
 */
export function minutosUteisDecorridos(desde: Date, ate: Date): number {
  if (ate.getTime() <= desde.getTime()) return 0;
  let total = 0;
  let ymd = toYmdInBrt(desde);
  const ultimo = toYmdInBrt(ate);
  for (let guarda = 0; guarda < 2000; guarda++) {
    if (ehDiaUtil(ymd)) {
      const abre = new Date(`${ymd}T08:00:00-03:00`).getTime();
      const fecha = new Date(`${ymd}T18:00:00-03:00`).getTime();
      const a = Math.max(abre, desde.getTime());
      const b = Math.min(fecha, ate.getTime());
      if (b > a) total += (b - a) / 60_000;
    }
    if (ymd >= ultimo) break;
    ymd = ymdMaisUmDia(ymd);
  }
  return Math.floor(total);
}

// ============================================================================
// Texto
// ============================================================================

/** "40 min", "2h", "2h10", "1 dia", "5 dias". */
export function duracaoCurta(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) {
    const resto = m % 60;
    return resto ? `${h}h${String(resto).padStart(2, "0")}` : `${h}h`;
  }
  const d = Math.floor(h / 24);
  return d === 1 ? "1 dia" : `${d} dias`;
}

export function diasTexto(dias: number): string {
  return dias === 1 ? "1 dia" : `${dias} dias`;
}

/** Dias corridos inteiros entre dois instantes (nunca negativo). */
export function diasCorridos(desde: Date, ate: Date): number {
  return Math.max(0, Math.floor((ate.getTime() - desde.getTime()) / DIA_MS));
}

const FMT_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "10h", "14h30". */
export function horaCurta(d: Date): string {
  const [h, m] = FMT_HORA.format(d).split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}

/** "hoje, 10h", "ontem, 14h30", "28/11, 10h". */
export function quandoReuniao(inicio: Date, agora: Date): string {
  const hoje = toYmdInBrt(agora);
  const dia = toYmdInBrt(inicio);
  const ontem = toYmdInBrt(new Date(agora.getTime() - DIA_MS));
  const hora = horaCurta(inicio);
  if (dia === hoje) return `hoje, ${hora}`;
  if (dia === ontem) return `ontem, ${hora}`;
  const [, mm, dd] = dia.split("-");
  return `${dd}/${mm}, ${hora}`;
}

const FMT_DIA_SEMANA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
});

/** Dia de uma reunião futura no trilho: "hoje", "amanhã", "qui" (até 6 dias) ou "12/12". */
export function rotuloDiaReuniao(inicio: Date, agora: Date): string {
  const hoje = toYmdInBrt(agora);
  const dia = toYmdInBrt(inicio);
  if (dia === hoje) return "hoje";
  const dias = Math.round(
    (new Date(`${dia}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / DIA_MS,
  );
  if (dias === 1) return "amanhã";
  if (dias > 1 && dias <= 6) return FMT_DIA_SEMANA.format(inicio).replace(".", "");
  const [, mm, dd] = dia.split("-");
  return `${dd}/${mm}`;
}

const ROTULO_INTERACAO: Record<string, string> = {
  ligacao: "Ligação",
  whatsapp_enviado: "WhatsApp enviado",
  whatsapp_recebido: "WhatsApp recebido",
  email: "E-mail",
  reuniao: "Reunião",
  contato: "Contato",
  contato_banco: "Contato com banco",
  analise_credito_solicitada: "Análise de crédito solicitada",
  vistoria_realizada: "Vistoria realizada",
  documento_recebido: "Documento recebido",
  anotacao: "Anotação",
};

/** Uma linha para o "último registro" da linha expandida. */
export function textoUltimoRegistro(tipo: string, conteudo: string | null): string {
  const rotulo = ROTULO_INTERACAO[tipo] ?? "Registro";
  const limpo = (conteudo ?? "").replace(/\s+/g, " ").trim();
  if (!limpo) return rotulo;
  const corte = limpo.length > 140 ? `${limpo.slice(0, 137).trimEnd()}…` : limpo;
  return `${rotulo}: ${corte}`;
}

// ============================================================================
// Classificação
// ============================================================================

/** Notas de prioridade dentro do grupo (a ordem dá a prioridade, não a cor). */
export const SCORE: Record<FilaItemTipo, number> = {
  promessa: 110, // a Credios deu uma hora ao cliente
  respondeu: 105, // conversa viva: ele escreveu e espera
  reuniao_sem_desfecho: 100,
  sla_estourado: 98,
  docs_novos: 95, // cliente enviou docs e ninguém olhou
  cadencia: 90, // +5 se atrasado
  novo_hoje: 85,
  dar_noticia: 75,
  alto_valor_parado: 60,
  faxina: 50,
};

/** O que a consulta sabe sobre o item — só fatos; a classificação sai daqui. */
export type Fato =
  | {
      tipo: "promessa";
      para: Date;
      pedida: boolean;
      /** false: só a equipe sabe da hora. */
      dita: boolean;
      motivo: string;
      assunto: string | null;
    }
  | { tipo: "reuniao_sem_desfecho"; inicio: Date }
  | {
      tipo: "primeiro_contato";
      atribuidoEm: Date | null;
      /** De quando conta o prazo (`sqlPrazoDesde`); pode estar minutos à frente. */
      prazoDesde: Date | null;
      perfil: string | null;
      /** Há alerta de primeiro contato atrasado em aberto. */
      alertaAberto: boolean;
    }
  | { tipo: "docs_novos"; quantidade: number }
  | {
      tipo: "cadencia";
      passoTipo: "mensagem" | "ligacao" | "decisao";
      passoIdx: number;
      totalPassos: number;
      titulo: string;
      energia: string | null;
      atrasoDias: number;
      /** Dias desde o último contato (ou desde que o lead foi atribuído). */
      diasSemContato: number | null;
    }
  | { tipo: "respondeu"; desde: Date }
  /** Análise ou negociação: o cliente está sem notícia. */
  | { tipo: "dar_noticia"; diasSemContato: number }
  | { tipo: "alto_valor_parado"; diasSemContato: number }
  | { tipo: "faxina"; diasParado: number };

export type Classificacao = {
  grupo: GrupoMesa;
  motivo: string;
  motivoTipo: FilaItemTipo;
  tom: TomMotivo;
  score: number;
  instrucao: string | null;
};

/**
 * A cadência do lead parou? Vale para passo de mensagem ou ligação (o passo de
 * decisão já cai em Decidir por conta própria). Sem data de contato conhecida,
 * conta como sem contato. A faxina (`qFaxina`) usa a mesma regra em SQL.
 */
export function cadenciaParada(f: {
  passoTipo: "mensagem" | "ligacao" | "decisao";
  atrasoDias: number;
  diasSemContato: number | null;
}): boolean {
  return (
    f.passoTipo !== "decisao" &&
    f.atrasoDias >= DIAS_CADENCIA_PARADA &&
    (f.diasSemContato == null || f.diasSemContato >= DIAS_SEM_CONTATO)
  );
}

function prazoPrimeiroContato(perfil: string | null): number {
  return ehPerfilA(perfil)
    ? PRAZO_PRIMEIRO_CONTATO_PERFIL_A_MIN
    : PRAZO_PRIMEIRO_CONTATO_MIN;
}

/**
 * Em qual grupo o item cai, com que texto e com que cor. É aqui que moram o
 * envelhecimento (decisão 26) e a regra "decidir não é urgente".
 */
export function classificar(fato: Fato, agora: Date = new Date()): Classificacao {
  switch (fato.tipo) {
    case "promessa": {
      const { titulo, vencida } = tituloPromessa(fato, agora);
      return {
        grupo: "agora",
        motivo: titulo,
        motivoTipo: "promessa",
        tom: vencida ? "atrasado" : "atencao",
        score: SCORE.promessa + (vencida ? 5 : 0),
        instrucao: fato.assunto ?? `${rotuloMotivo(fato.motivo)}.`,
      };
    }

    case "reuniao_sem_desfecho": {
      const quando = quandoReuniao(fato.inicio, agora);
      const velha =
        agora.getTime() - fato.inicio.getTime() >
        LIMITE_DIAS_REUNIAO_SEM_DESFECHO * DIA_MS;
      if (velha) {
        const dias = diasCorridos(fato.inicio, agora);
        return {
          grupo: "decidir",
          motivo: `Reunião de ${quando} sem registro há ${diasTexto(dias)}`,
          motivoTipo: "reuniao_sem_desfecho",
          tom: "atencao",
          score: SCORE.reuniao_sem_desfecho,
          instrucao: "Já faz tempo: registre o que aconteceu.",
        };
      }
      return {
        grupo: "agora",
        motivo: `Reunião de ${quando}, sem registro`,
        motivoTipo: "reuniao_sem_desfecho",
        tom: "atrasado",
        score: SCORE.reuniao_sem_desfecho,
        instrucao: "Conte como foi.",
      };
    }

    case "primeiro_contato": {
      const { atribuidoEm, prazoDesde, perfil, alertaAberto } = fato;
      // Envelheceu: depois de mais de 2 dias úteis isso é uma decisão ("ainda
      // vale?"), não uma urgência (F-a5: o print mostrava "sem 1º contato há 72d").
      if (atribuidoEm && primeiroContatoEnvelheceu(atribuidoEm, agora)) {
        const dias = diasCorridos(atribuidoEm, agora);
        return {
          grupo: "decidir",
          motivo: `1º contato atrasado há ${diasTexto(dias)} — ainda vale?`,
          motivoTipo: "sla_estourado",
          tom: "atencao",
          score: SCORE.sla_estourado,
          instrucao: "Faça o contato ou encerre o lead.",
        };
      }

      const prazo = prazoPrimeiroContato(perfil);
      const uteis = prazoDesde ? minutosUteisDecorridos(prazoDesde, agora) : null;
      const atraso = uteis != null ? uteis - prazo : 0;

      if (alertaAberto || atraso > 0) {
        return {
          grupo: "agora",
          motivo:
            atraso > 0
              ? `1º contato atrasado há ${duracaoCurta(atraso)}`
              : "1º contato atrasado",
          motivoTipo: "sla_estourado",
          tom: "atrasado",
          score: SCORE.sla_estourado,
          instrucao: "Apresente-se como o consultor do caso.",
        };
      }

      // Ainda dentro do prazo (ou o aviso ao consultor ainda vai sair).
      if (uteis != null && (uteis > 0 || dentroHorarioComercial(agora))) {
        const restante = prazo - uteis;
        return {
          grupo: "agora",
          motivo: `1º contato — vence em ${duracaoCurta(Math.max(1, restante))}`,
          motivoTipo: "novo_hoje",
          tom: restante <= 10 ? "atencao" : "normal",
          score: SCORE.novo_hoje,
          instrucao: "Apresente-se como o consultor do caso.",
        };
      }
      return {
        grupo: "agora",
        motivo: "Novo — chegou fora do horário comercial",
        motivoTipo: "novo_hoje",
        tom: "normal",
        score: SCORE.novo_hoje,
        instrucao: "Primeiro contato assim que abrir o expediente.",
      };
    }

    case "docs_novos": {
      const n = fato.quantidade;
      return {
        grupo: "agora",
        motivo: `${n} ${n === 1 ? "documento novo" : "documentos novos"} no portal`,
        motivoTipo: "docs_novos",
        tom: "atencao",
        score: SCORE.docs_novos,
        instrucao: "Revise e dê retorno ao cliente.",
      };
    }

    case "cadencia": {
      const atrasoTxt =
        fato.atrasoDias > 0 ? ` · ${diasTexto(fato.atrasoDias)} de atraso` : "";
      if (fato.passoTipo === "decisao") {
        return {
          grupo: "decidir",
          motivo:
            fato.diasSemContato != null
              ? `Sem resposta há ${diasTexto(fato.diasSemContato)} — decidir`
              : "Fim da cadência — decidir",
          motivoTipo: "cadencia",
          tom: "atencao",
          score: SCORE.cadencia,
          instrucao: "Ligue mais uma vez. Depois, mantenha por 7 dias ou encerre.",
        };
      }
      const passoTxt = fato.passoTipo === "ligacao" ? "ligação" : "mensagem";
      const instrucao = [fato.titulo, fato.energia].filter(Boolean).join(" — ");
      return {
        grupo: "hoje",
        motivo: `Passo ${fato.passoIdx + 1} de ${fato.totalPassos} · ${passoTxt}${atrasoTxt}`,
        motivoTipo: "cadencia",
        tom: fato.atrasoDias > 0 ? "atencao" : "normal",
        score: SCORE.cadencia + (fato.atrasoDias > 0 ? 5 : 0),
        instrucao: instrucao || null,
      };
    }

    case "respondeu": {
      const min = (agora.getTime() - fato.desde.getTime()) / 60_000;
      return {
        grupo: "agora",
        motivo: min < 1 ? "Respondeu agora" : `Respondeu há ${duracaoCurta(min)}`,
        motivoTipo: "respondeu",
        // Virou o dia útil sem resposta: atrasado.
        tom: diasUteisEntre(fato.desde, agora) >= 1 ? "atrasado" : "atencao",
        score: SCORE.respondeu,
        instrucao: "Leia a conversa e responda.",
      };
    }

    case "dar_noticia":
      return {
        grupo: "hoje",
        motivo: `Sem notícia há ${diasTexto(fato.diasSemContato)}`,
        motivoTipo: "dar_noticia",
        tom: "atencao",
        score: SCORE.dar_noticia,
        instrucao: "Conte em que pé está o caso, mesmo sem novidade.",
      };

    case "alto_valor_parado":
      return {
        grupo: "decidir",
        motivo: `Alto valor sem contato há ${diasTexto(fato.diasSemContato)}`,
        motivoTipo: "alto_valor_parado",
        tom: "atencao",
        score: SCORE.alto_valor_parado,
        instrucao: "Retome a conversa ou encerre.",
      };

    case "faxina":
      return {
        grupo: "decidir",
        motivo: `Parado há ${diasTexto(fato.diasParado)} — decidir`,
        motivoTipo: "faxina",
        tom: "atencao",
        score: SCORE.faxina,
        instrucao: "Retomar a cadência ou encerrar o lead.",
      };
  }
}

// ============================================================================
// Agrupamento e contagem
// ============================================================================

/** Quando o mesmo lead cai em mais de um grupo, vale o mais urgente. */
const PESO_GRUPO: Record<GrupoMesa, number> = { agora: 3, hoje: 2, decidir: 1 };

/** Lead novo de Perfil A passa na frente de tudo no "Agora". */
function perfilAEmNovo(i: FilaItem): number {
  return ehPerfilA(i.perfil) && i.status === "novo" ? 1 : 0;
}

function porPrioridade(a: FilaItem, b: FilaItem): number {
  return (
    perfilAEmNovo(b) - perfilAEmNovo(a) ||
    b.score - a.score ||
    (b.valorCreditoCentavos ?? 0) - (a.valorCreditoCentavos ?? 0) ||
    a.leadNome.localeCompare(b.leadNome, "pt-BR")
  );
}

/** A identidade de uma linha (ver `FilaItem.chave`). */
export function chaveDaLinha(leadId: string, fato: Fato, acao: FilaAcao, agora: Date): string {
  const oQue =
    fato.tipo === "respondeu"
      ? fato.desde.getTime()
      : fato.tipo === "promessa"
        ? fato.para.getTime()
        : fato.tipo === "cadencia"
          ? fato.passoIdx
          : acao.tipo === "desfecho_reuniao"
            ? acao.reuniaoId
            : "";
  return [leadId, fato.tipo, oQue, toYmdInBrt(agora)].join(":");
}

/**
 * Junta todas as consultas numa fila agrupada: um motivo por lead (o do grupo
 * mais urgente), ordem de prioridade dentro de cada grupo e contagem REAL — o
 * teto de linhas enviadas ao navegador não esconde o total.
 */
export function montarGrupos(
  itens: FilaItem[],
  limite: number = LIMITE_ITENS_POR_GRUPO,
): Record<GrupoMesa, GrupoFila> {
  const porLead = new Map<string, FilaItem>();
  for (const item of itens) {
    const atual = porLead.get(item.leadId);
    if (
      !atual ||
      PESO_GRUPO[item.grupo] > PESO_GRUPO[atual.grupo] ||
      (item.grupo === atual.grupo && item.score > atual.score)
    ) {
      porLead.set(item.leadId, item);
    }
  }

  const resultado: Record<GrupoMesa, GrupoFila> = {
    agora: { total: 0, atrasados: 0, itens: [] },
    hoje: { total: 0, atrasados: 0, itens: [] },
    decidir: { total: 0, atrasados: 0, itens: [] },
  };
  const todos: Record<GrupoMesa, FilaItem[]> = { agora: [], hoje: [], decidir: [] };
  for (const item of porLead.values()) todos[item.grupo].push(item);

  for (const g of GRUPOS) {
    const ordenados = todos[g].sort(porPrioridade);
    resultado[g] = {
      total: ordenados.length,
      atrasados: ordenados.filter((i) => i.tom === "atrasado").length,
      itens: ordenados.slice(0, limite),
    };
  }
  return resultado;
}
