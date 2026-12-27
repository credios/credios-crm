// "Sugerida agora": qual mensagem pronta combina com o que já aconteceu com o
// cliente. Regra fixa, sem inteligência artificial (plano de 25/12/2026). Uma
// função só alimenta o menu da ficha, o Próximo passo e a Minha mesa. Puro.
//
// Vale a primeira linha que servir; sem sugestão segura, não sugere nada.

import { porCodigo, type CodigoMensagem, type SituacaoId } from "./catalogo";

export type FatosDaSugestao = {
  produto: string;
  status: string;
  /** Etapa que não anda mais (fechado, perdido, desqualificado…). */
  encerrado: boolean;
  /** Algum consultor já falou com o cliente (`consultorFezContato`). */
  consultorFalou: boolean;
  /** Contou o caso à Heloísa e ainda não falou com o consultor. */
  conversouComHeloisa: boolean;
  /** Reunião que passou e ninguém disse se aconteceu. */
  reuniaoSemDesfecho: boolean;
  /**
   * A Credios combinou uma hora para falar com ele. `retoma`: ele espera o
   * primeiro contato, e não uma resposta específica (`cabeRetomarConversa`).
   */
  promessa: { retoma: boolean } | null;
  /** A última mensagem é do cliente e ninguém respondeu. */
  clienteEsperando: boolean;
  /** Faltou à última reunião e ninguém falou com ele depois. */
  faltouReuniao: boolean;
  reuniaoFutura: { hoje: boolean } | null;
  /** Dias corridos desde o último contato (ou desde a entrada, sem contato). */
  diasSemContato: number | null;
  /** Alguém falou com o cliente depois que ele entrou nesta etapa. */
  contatoNaEtapa: boolean;
  /** Tarefa da cadência que vence hoje ou já venceu. */
  tarefa: {
    tipo: "mensagem" | "ligacao" | "decisao";
    templateId: string | null;
    atrasoDias: number;
  } | null;
};

export type Sugestao = {
  /** Null = o melhor é não usar texto pronto. */
  mensagemId: string | null;
  motivo: string;
  /** Sem texto: em qual situação o menu já abre. */
  abrirEm?: SituacaoId;
};

/** Notícia a cada 5 dias sem contato, em análise e negociação. */
export const DIAS_SEM_NOTICIA = 5;
export const ETAPAS_DE_ANALISE = ["aguardando_cadastro", "em_negociacao"];
const ETAPAS_INICIAIS = ["novo", "aguardando_resposta", "reuniao_agendada", "conversa_inicial"];
const DIAS_TAREFA_PARADA = 7;
const DIAS_SEM_CONTATO = 5;
/** A partir daqui o texto da tarefa ("o próximo passo são os documentos") soaria estranho. */
const DIAS_RETOMAR = 15;

export function sugerirMensagem(f: FatosDaSugestao): Sugestao | null {
  if (f.encerrado) return null;
  const condominio = f.produto === "CONDOMINIO";
  const usar = (codigo: CodigoMensagem, motivo: string): Sugestao => ({
    mensagemId: porCodigo(codigo).id,
    motivo,
  });

  if (f.reuniaoSemDesfecho) {
    return { mensagemId: null, motivo: "Registre primeiro o que aconteceu na reunião." };
  }
  const cabeRetomar = !f.promessa || f.promessa.retoma;
  if (!f.consultorFalou && f.conversouComHeloisa && cabeRetomar && !condominio) {
    return usar("1", "Ele já contou o caso à Heloísa. Você ainda não falou com ele.");
  }
  if (f.promessa) {
    return {
      mensagemId: null,
      motivo: "Ele espera o contato que foi combinado. Leia a conversa e fale do caso dele.",
      abrirEm: "duvidas",
    };
  }
  if (f.clienteEsperando) {
    return {
      mensagemId: null,
      motivo: "Ele escreveu por último. Leia a conversa antes de responder.",
      abrirEm: "duvidas",
    };
  }
  if (!f.consultorFalou && ETAPAS_INICIAIS.includes(f.status)) {
    if (condominio) return usar("C1", "Ninguém falou com o síndico ainda.");
    if (f.reuniaoFutura) return usar("5", "Ele marcou uma reunião e ainda não te conhece.");
    return usar("2", "Você ainda não falou com ele, e ele não contou o caso à Heloísa.");
  }
  if (f.faltouReuniao && !condominio) {
    return usar("7", "Ele faltou à reunião e ninguém falou com ele depois.");
  }
  if (f.reuniaoFutura?.hoje && !condominio) return usar("6", "A reunião é hoje.");

  if (ETAPAS_DE_ANALISE.includes(f.status)) {
    const dias = f.diasSemContato ?? DIAS_SEM_NOTICIA;
    if (condominio) {
      return dias >= DIAS_SEM_NOTICIA || !f.contatoNaEtapa
        ? usar("C4", semNoticia(dias, "O síndico"))
        : null;
    }
    if (dias >= DIAS_SEM_NOTICIA) return usar("14", semNoticia(dias, "O cliente"));
    if (f.status === "aguardando_cadastro" && !f.contatoNaEtapa) {
      return usar("13", "O caso entrou em análise e ele ainda não sabe.");
    }
    return null;
  }

  const t = f.tarefa;
  if (!t) return null;
  const semContato = f.diasSemContato ?? DIAS_SEM_CONTATO;
  const parada = t.atrasoDias >= DIAS_TAREFA_PARADA && semContato >= DIAS_SEM_CONTATO;
  if (parada || semContato >= DIAS_RETOMAR) {
    return usar(
      condominio ? "C6" : "19",
      f.diasSemContato
        ? `Sem contato há ${f.diasSemContato} dias. Retome de onde pararam ou encerre.`
        : "Parado há dias. Retome de onde pararam ou encerre.",
    );
  }
  if (!t.templateId) return null;
  return {
    mensagemId: t.templateId,
    motivo:
      t.tipo === "ligacao"
        ? "A tarefa de hoje é ligar. Se ele não atender, mande esta."
        : t.tipo === "decisao"
          ? "É a última tarefa desta etapa. Se for encerrar, você pode se despedir."
          : "É a tarefa de hoje.",
  };
}

/** As que a regra acima usa: o editor não deixa excluir, só desativar. */
const SUGERIDAS: readonly CodigoMensagem[] = [
  "1", "2", "5", "6", "7", "13", "14", "19", "C1", "C4", "C6",
];
export const ehSugeridaPeloCrm = (id: string): boolean =>
  SUGERIDAS.some((codigo) => porCodigo(codigo).id === id);

/** Dizem mais que o "tentei te ligar" da tarefa: faltou à reunião, ou sumiu há tempo. */
const NO_LUGAR_DO_NAO_ATENDEU = [porCodigo("7").id, porCodigo("19").id, porCodigo("C6").id];

/** O que o botão de uma linha da Minha mesa ou do Próximo passo vai fazer. */
export type AcaoComMensagem =
  | "primeiro_contato"
  | "promessa"
  | "mensagem"
  | "ligacao"
  | "decisao"
  | "dar_noticia"
  | "retomar";

/**
 * A mensagem que essa ação usa: a sugerida para o momento do cliente e, na falta
 * dela, a da tarefa. Null = abrir a conversa sem texto pronto. Quando a regra
 * manda não usar texto pronto (ele escreveu, espera um contato combinado), a
 * tarefa também não oferece nenhum.
 */
export function mensagemDaAcao(o: {
  acao: AcaoComMensagem;
  produto: string;
  sugestao: Pick<Sugestao, "mensagemId"> | null;
  tarefaId: string | null;
}): string | null {
  if (o.sugestao && !o.sugestao.mensagemId) return null;
  const sugeridaId = o.sugestao?.mensagemId ?? null;
  const condominio = o.produto === "CONDOMINIO";
  switch (o.acao) {
    // Quem espera um contato combinado só recebe texto pronto se for o que
    // retoma a conversa com a Heloísa.
    case "promessa":
      return sugeridaId === porCodigo("1").id ? sugeridaId : null;
    case "mensagem":
      return sugeridaId ?? o.tarefaId;
    // De apoio ("não atendeu"). Quem faltou à reunião ou está há muito tempo sem
    // contato recebe a que fala disso.
    case "ligacao":
      return sugeridaId && NO_LUGAR_DO_NAO_ATENDEU.includes(sugeridaId) ? sugeridaId : o.tarefaId;
    // A despedida opcional do fim da etapa.
    case "decisao":
      return o.tarefaId;
    case "primeiro_contato":
      return sugeridaId ?? porCodigo(condominio ? "C1" : "2").id;
    case "dar_noticia":
      return sugeridaId ?? porCodigo(condominio ? "C4" : "14").id;
    case "retomar":
      return sugeridaId ?? porCodigo(condominio ? "C6" : "19").id;
  }
}

function semNoticia(dias: number, quem: string): string {
  return dias > 0
    ? `${quem} está sem notícia há ${dias} ${dias === 1 ? "dia" : "dias"}.`
    : `${quem} ainda não recebeu notícia desta etapa.`;
}
