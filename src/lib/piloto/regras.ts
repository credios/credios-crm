// Piloto de atendimento por IA (owner, 27/12/2026): quem escolhe seguir com a
// Heloísa vai da qualificação direto para a explicação da operação e os
// documentos, sem oferta de reunião. Só CGI, só quem escolheu. Quem escolhe o
// consultor segue as regras de sempre.
//
// Três exceções às regras do CRM, válidas SÓ para quem está no piloto:
//  1. não oferecemos reunião no fim da qualificação (só se ele pedir uma pessoa);
//  2. o consultor é avisado do lead, sem a cobrança do primeiro contato;
//  3. a Heloísa lembra dos documentos até 3 vezes e depois passa ao consultor.
//
// Puro (sem banco): testado em tests/piloto-ia.test.ts.

/** O que o botão da tela final escreve no WhatsApp do cliente. */
export const FRASE_ESCOLHA_IA = "Quero seguir com a Heloísa";

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** A mensagem é a escolha pela Heloísa (frase do botão, inteira ou retocada)? */
export function escolheuHeloisa(texto: string): boolean {
  const t = semAcento(texto);
  if (/\bnao\b/.test(t)) return false;
  return /\b(seguir|continuar|comecar|ser atendid[oa])\s+(com|pel)a?\s*(a\s+)?helo[iy][sz]a\b/.test(t);
}

/** Resposta rápida dos lembretes de documentos (igual ao modelo aprovado na Meta). */
export const BOTAO_PESSOA = "Falar com uma pessoa";

/** O cliente tocou em "Falar com uma pessoa"? Não depende da leitura da IA. */
export function tocouFalarComPessoa(texto: string): boolean {
  const alvo = semAcento(BOTAO_PESSOA);
  return texto.split("\n").some((l) => semAcento(l).trim().replace(/[.!]+$/, "") === alvo);
}

/** A escolha vale por este tempo; depois disso, um pedido novo começa do zero. */
export const VALIDADE_ESCOLHA_DIAS = 90;

/** O link do cliente também mostra o andamento: vale mais que os 30 dias de sempre. */
export const DIAS_LINK_PILOTO = 90;

/** Quanto a Heloísa espera o cliente chamar antes de escrever primeiro. */
export const ESPERA_CLIENTE_CHAMAR_MIN = 10;

/** Página nova do teste (o site manda `variante` com o cadastro). */
export const VARIANTE_IA = "B";

/** O cadastro veio da página que oferece o atendimento pela Heloísa? */
export function veioDaVarianteIa(rawPayload: unknown): boolean {
  const p = (rawPayload ?? {}) as Record<string, unknown>;
  const completo = (p.completo ?? p) as Record<string, unknown>;
  return completo.variante === VARIANTE_IA;
}

export type MotivoSaida =
  | "pediu_pessoa"
  | "analise_consultor"
  | "lembretes_esgotados"
  | "escolheu_consultor"
  | "sem_resposta"
  | "sem_conversa"
  | "pediu_parada"
  | "desistiu"
  | "marcou_reuniao"
  | "consultor_assumiu"
  | "desligado"
  | "outro_caminho";

export const MOTIVO_SAIDA_ROTULO: Record<MotivoSaida, string> = {
  pediu_pessoa: "o cliente pediu para falar com uma pessoa",
  analise_consultor: "o caso precisa da análise do consultor",
  lembretes_esgotados: "3 lembretes de documentos sem resposta",
  escolheu_consultor: "o cliente preferiu o consultor",
  sem_resposta: "o cliente parou de responder antes de receber o link dos documentos",
  sem_conversa: "a conversa com a Heloísa não chegou a começar",
  pediu_parada: "o cliente pediu para parar as mensagens",
  desistiu: "o cliente disse que não tem interesse",
  marcou_reuniao: "a reunião com o consultor foi marcada",
  consultor_assumiu: "o consultor já conversa com o cliente",
  desligado: "o atendimento por IA foi desligado",
  outro_caminho: "o atendimento seguiu por outro caminho",
};

// ── Etiqueta "IA" na lista e no kanban ───────────────────────────────────────

export type EtiquetaIa = {
  /** A Heloísa ainda conduz. */
  ativo: boolean;
  /** O que o tooltip diz. */
  texto: string;
};

const DIA_MES = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** Quem escolheu a Heloísa leva a etiqueta para sempre; `ativo` diz se ela ainda conduz. */
export function etiquetaIa(p: {
  /** O último passo dele foi sair do atendimento por IA. */
  saiu: boolean;
  motivo: MotivoSaida | null;
  em: Date;
  status: string;
  /** `PILOTO_IA` ligada para este telefone. */
  ligado: boolean;
  agora?: Date;
}): EtiquetaIa {
  const dia = DIA_MES.format(p.em);
  if (p.saiu) {
    const motivo = p.motivo && MOTIVO_SAIDA_ROTULO[p.motivo];
    return {
      ativo: false,
      texto: `Escolheu a Heloísa. O atendimento por IA terminou em ${dia}${motivo ? `: ${motivo}` : ""}.`,
    };
  }
  const vale = (p.agora ?? new Date()).getTime() - p.em.getTime() < VALIDADE_ESCOLHA_DIAS * 86_400_000;
  const ativo = p.ligado && vale && !["fechado", "perdido", "desqualificado"].includes(p.status);
  return {
    ativo,
    texto: ativo ? `Escolheu a Heloísa em ${dia}. Ela conduz o atendimento.` : `Escolheu a Heloísa em ${dia}. Ela não conduz mais.`,
  };
}

// ── Aviso que a Meta recusou ─────────────────────────────────────────────────

export const MAX_TENTATIVAS_AVISO = 3;
const ESPERA_TENTATIVA_MS = 3_600_000;

/** Pode tentar de novo um aviso que falhou? Três tentativas, com 1 hora entre elas. */
export function podeTentarDeNovo(falhas: Date[], agora = new Date()): boolean {
  if (falhas.length >= MAX_TENTATIVAS_AVISO) return false;
  return falhas.every((f) => agora.getTime() - f.getTime() >= ESPERA_TENTATIVA_MS);
}

// ── Lembretes de documentos ──────────────────────────────────────────────────

const DIA_MS = 24 * 3_600_000;

/** Silêncio antes de cada lembrete: 1º dia, 3º dia e 7º dia. */
const ESPERA_DIAS = [1, 2, 4] as const;
export const MAX_LEMBRETES = ESPERA_DIAS.length;
/** Depois do último, quanto esperar antes de passar ao consultor. */
const ESPERA_FINAL_DIAS = 1;

export type PassoLembrete = { tipo: "esperar" } | { tipo: "lembrar"; numero: 1 | 2 | 3 } | { tipo: "passar_ao_consultor" };

/**
 * O que fazer com quem recebeu o link e ainda não completou os documentos. A
 * contagem parte do último sinal de vida (mensagem, arquivo ou lembrete): quem
 * responde ou manda algo ganha tempo, e o total nunca passa de 3.
 */
export function proximoPassoLembrete(p: {
  enviados: number;
  /** Última mensagem ou arquivo do cliente, ou a oferta do link. */
  ultimoSinal: Date;
  ultimoLembrete: Date | null;
  /** Lembretes que a Meta recusou. Com 3, quem fala com ele é o consultor. */
  falhas?: number;
  /** O último não saiu: tenta de novo no dia seguinte, sem esperar o prazo todo. */
  ultimoFalhou?: boolean;
  agora: Date;
}): PassoLembrete {
  const desde = Math.max(p.ultimoSinal.getTime(), p.ultimoLembrete?.getTime() ?? 0);
  const passou = p.agora.getTime() - desde;
  if (p.enviados >= MAX_LEMBRETES) {
    return passou >= ESPERA_FINAL_DIAS * DIA_MS ? { tipo: "passar_ao_consultor" } : { tipo: "esperar" };
  }
  if (passou < (p.ultimoFalhou ? 1 : ESPERA_DIAS[p.enviados]!) * DIA_MS) return { tipo: "esperar" };
  return (p.falhas ?? 0) >= MAX_LEMBRETES
    ? { tipo: "passar_ao_consultor" }
    : { tipo: "lembrar", numero: (p.enviados + 1) as 1 | 2 | 3 };
}

/** Lembrete só em dia de expediente, das 9h às 17h. */
export function horaDeLembrar(p: { semExpediente: boolean; diaSemana: number; hora: number }): boolean {
  return !p.semExpediente && p.diaSemana >= 1 && p.diaSemana <= 5 && p.hora >= 9 && p.hora < 17;
}
