// Tipos + lógica PURA da cadência (sem server-only — testável e importável de
// client components pra tipagem).

export type PassoTipo = "mensagem" | "ligacao" | "decisao";

export type PassoCadencia = {
  titulo: string;
  /** Dias APÓS o passo anterior (passo 0 = após a entrada no estágio). */
  deltaDias: number;
  tipo: PassoTipo;
  /**
   * mensagens_template.id. Na mensagem, o texto da tarefa; na ligação, o de
   * apoio ("não atendeu"); na decisão, a despedida opcional.
   */
  templateId: string | null;
  /** Frase de energia exibida no card da Mesa. */
  energia: string | null;
};

export type CadenciaStatus = {
  id: string;
  statusKey: string;
  /** Produto da cadência (src/lib/produtos.ts) — cada produto tem as suas. */
  produto: string;
  passos: PassoCadencia[];
  ativa: boolean;
};

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Identifica a tarefa que a pessoa está vendo. Uma aba aberta desde ontem manda
 * a chave antiga e o servidor recusa, em vez de dar por feita a tarefa seguinte.
 */
export function chaveDaTarefa(l: {
  status: string;
  cadenciaPasso: number | null;
  cadenciaInicioEm: Date | null;
}): string | null {
  if (l.cadenciaPasso == null) return null;
  return `${l.status}:${l.cadenciaPasso}:${l.cadenciaInicioEm?.getTime() ?? 0}`;
}

/**
 * Mandar esta mensagem conclui a tarefa? Vale a da tarefa e a de apoio da
 * ligação. "Decidir" nunca se conclui por mensagem: quem decide é o consultor.
 */
export function mensagemCumpreTarefa(
  passo: Pick<PassoCadencia, "tipo" | "templateId"> | null | undefined,
  templateId: string | null | undefined,
  /** Mensagens que valem pela da tarefa (ex.: "Não nos encontramos" no lugar da retomada). */
  equivalentes: readonly string[] = [],
): boolean {
  if (!passo || !templateId || passo.tipo === "decisao") return false;
  return passo.templateId === templateId || equivalentes.includes(templateId);
}

/** Data mais longe que dá para adiar uma tarefa (espera de habite-se, assembleia). */
export const ADIAR_MAX_DIAS = 180;

/** Data do próximo passo após executar/pular o atual. Null = já está na decisão. */
export function proximaDataAposExecutar(
  passos: PassoCadencia[],
  passoAtual: number,
  agora: Date = new Date(),
): { proximoPasso: number; proximaEm: Date } | null {
  const proximo = passoAtual + 1;
  if (proximo >= passos.length) return null;
  return {
    proximoPasso: proximo,
    proximaEm: new Date(agora.getTime() + passos[proximo]!.deltaDias * DIA_MS),
  };
}

/**
 * Motivo canônico de PERDIDO quando o encerramento vem da cadência/faxina/
 * auto-perdido (valores de MOTIVOS_PERDIDO — agrupam certo nos relatórios).
 * Regra do owner: conversa_inicial e aguardando_resposta → "Sem resposta";
 * estágios com esforço maior (docs) → "Sem retorno após várias tentativas".
 */
export function motivoPerdidoPadrao(status: string): string {
  if (status === "conversa_inicial" || status === "aguardando_resposta" || status === "novo") {
    return "Sem resposta";
  }
  return "Sem retorno após várias tentativas";
}

/**
 * O desfecho de reunião só move o lead automaticamente (realizada → docs,
 * sem reunião → etapaSemReuniao) se ele ainda está num estágio PRÉ-reunião.
 * Lead que já avançou além (docs, negociação, fechado…) mantém o status —
 * o desfecho vira só registro. Caso real: card antigo de reunião respondido
 * dias depois REGREDIU um lead em_negociacao pra aguardando_documentacao.
 */
export function desfechoReuniaoMoveLead(status: string): boolean {
  return [
    "novo",
    "aguardando_resposta",
    "reuniao_agendada",
    "conversa_inicial",
  ].includes(status);
}

/**
 * Para onde vai quem ficou sem a reunião (faltou, cancelou, a Credios desmarcou
 * ou não entrou): esperar a resposta dele. "Conversa inicial" vem depois da
 * reunião e é de quem já falou com o consultor; quem está lá continua (owner,
 * 26/12/2026).
 */
export function etapaSemReuniao(status: string): "aguardando_resposta" | "conversa_inicial" {
  return status === "conversa_inicial" ? "conversa_inicial" : "aguardando_resposta";
}
