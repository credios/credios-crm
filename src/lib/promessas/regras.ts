// Regras puras da promessa de contato: o que cumpre, o que cancela e quando
// avisar. Sem banco — testadas em tests/promessa-regras.test.ts.

import { minutosUteisEntre } from "@/lib/horario-comercial";

export const MOTIVOS_PROMESSA = [
  "pediu_pessoa",
  "recusou_reuniao",
  "falta_dado",
  "analise_consultor",
  "assunto_consultor",
  "na_sala",
  "sem_heloisa",
  "falha_tecnica",
  "voltou_a_escrever",
  "resposta_pendente",
  "consultor_ausente",
  "combinado_reuniao",
] as const;
export type MotivoPromessa = (typeof MOTIVOS_PROMESSA)[number];

/**
 * O cliente espera o primeiro contato depois de contar o caso à Heloísa: cabe a
 * mensagem que retoma a conversa. Nos outros motivos ele espera algo específico
 * (está na sala, fez uma pergunta, ficou sem a reunião) e o texto pronto erraria.
 */
const RETOMA: readonly string[] = ["pediu_pessoa", "recusou_reuniao", "falta_dado", "analise_consultor"];
export const cabeRetomarConversa = (motivo: string): boolean => RETOMA.includes(motivo);

/** Como o motivo aparece para a equipe (Minha mesa, ficha, avisos). */
export const ROTULO_MOTIVO: Record<MotivoPromessa, string> = {
  pediu_pessoa: "Pediu para falar com uma pessoa",
  recusou_reuniao: "Preferiu falar sem reunião por vídeo",
  falta_dado: "Qualificação terminou com dado faltando",
  analise_consultor: "Qualificação concluída, esperando a sua análise",
  assunto_consultor: "Fez uma pergunta que é com você",
  na_sala: "Está esperando na videochamada",
  sem_heloisa: "Escreveu no número da Credios",
  falha_tecnica: "Ficou sem resposta por falha técnica",
  voltou_a_escrever: "Voltou a escrever depois do encerramento",
  resposta_pendente: "Falta dar a resposta sobre a solicitação",
  consultor_ausente: "Ficou sem a reunião porque você não conseguiu entrar",
  combinado_reuniao: "Você combinou na reunião que voltaria a falar",
};

export function rotuloMotivo(m: string): string {
  return ROTULO_MOTIVO[m as MotivoPromessa] ?? "Espera o seu contato";
}

/**
 * Tipos de registro que contam como "o consultor falou com o cliente". Mais
 * restrito que TIPOS_CONTATO_DIRETO (contato-consultor.ts): documento recebido,
 * mensagem recebida e mudança de status não são retorno ao cliente. Espelho em
 * SQL: `condicaoCumpre` (registrar.ts).
 */
export const TIPOS_QUE_CUMPREM = ["whatsapp_enviado", "email", "reuniao", "contato"] as const;

const sim = (v: unknown) => String(v) === "true";

/** Só para registros COM autor (os automáticos não têm). */
export function cumprePromessa(i: { tipo: string; conteudo?: string | null; metadata?: unknown }): boolean {
  const m = (i.metadata ?? {}) as {
    atendida?: unknown;
    atendeu?: unknown;
    contato?: unknown;
    desfecho?: unknown;
  };
  // Reunião a que o cliente não veio: ninguém falou com ele.
  if (m.desfecho === "no_show") return false;
  if ((TIPOS_QUE_CUMPREM as readonly string[]).includes(i.tipo)) return true;
  if (i.tipo === "ligacao") return String(m.atendida ?? m.atendeu ?? "true") !== "false";
  if (i.tipo === "anotacao") return sim(m.contato) || i.conteudo === "Último contato registrado";
  return false;
}

/** Ligação sem resposta: é tentativa, não contato. */
export function ehTentativa(i: { tipo: string; metadata?: unknown }): boolean {
  return i.tipo === "ligacao" && !cumprePromessa(i);
}

/** Minutos úteis antes da hora em que o consultor é lembrado. */
export const LEMBRETE_MIN = 30;
/** Promessa curta demais não tem lembrete: o aviso da criação basta. */
export const SEM_LEMBRETE_ABAIXO_MIN = 45;
/** Dono é o Gabriel e passou disso: Rodrigo entra em cópia. */
export const ESCALA_MIN = 60;

export type AvisoPromessa = "lembrete" | "vencida" | "escalada" | null;

export type EstadoPromessa = {
  criadaEm: Date;
  prometidaPara: Date;
  lembreteEm: Date | null;
  alertaEm: Date | null;
  escaladaEm: Date | null;
};

/** Próximo aviso devido agora (um por vez). `donoCobra`: o dono é quem recebe a cobrança geral. */
export function avisoDevido(p: EstadoPromessa, agora: Date, donoCobra: boolean): AvisoPromessa {
  if (agora >= p.prometidaPara) {
    if (!p.alertaEm) return "vencida";
    if (donoCobra && !p.escaladaEm && minutosUteisEntre(p.prometidaPara, agora) >= ESCALA_MIN) return "escalada";
    return null;
  }
  if (p.lembreteEm) return null;
  if (minutosUteisEntre(p.criadaEm, p.prometidaPara) < SEM_LEMBRETE_ABAIXO_MIN) return null;
  // Fora do expediente os minutos não andam (promessa para segunda às 10h
  // começa a contar às 8h) — o lembrete nunca sai de madrugada.
  return minutosUteisEntre(agora, p.prometidaPara) <= LEMBRETE_MIN ? "lembrete" : null;
}
