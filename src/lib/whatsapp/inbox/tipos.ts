// Tipos da caixa de entrada do WhatsApp, usados no servidor e na tela.

import type { AudioId } from "@/lib/whatsapp/audios/roteiros";
import type { EtapaConversa, SituacaoConversa } from "@/lib/whatsapp/parceiros";

export type FiltroConversas = "todas" | "nao_lidas" | "esperando" | "sem_cadastro" | "arquivadas";

export const FILTROS: FiltroConversas[] = ["todas", "nao_lidas", "esperando", "sem_cadastro", "arquivadas"];

/**
 * cliente; heloisa (automática, no número dela); assistente (automática, no
 * número do consultor); equipe (pela tela); consultor (pelo celular).
 */
export type AutorMensagem = "cliente" | "heloisa" | "assistente" | "equipe" | "consultor";

/** O assistente nesta conversa, para quem é dono do número. */
export type AssistenteDaTela = {
  acao: "ligado" | "desligado" | "pausado";
  orientacao: string;
  /** Por que parou sozinho, em palavras. */
  motivo: string | null;
  nota: string | null;
};

/** Conversa da Heloísa com quem é ou quer ser parceiro. Nunca leva CPF nem CNPJ. */
export type ParceiroDaConversa = {
  /** Null = ainda sem cadastro. */
  parceiroId: string | null;
  conversaId: string;
  /** Do cadastro; sem ele, o que a pessoa informou. */
  nome: string | null;
  etapa: EtapaConversa;
  situacao: SituacaoConversa;
};

export type ConversaResumo = {
  chave: string;
  /** Lead, parceiro, nome do perfil no WhatsApp ou o telefone. */
  nome: string;
  nomePerfil: string | null;
  /** Só dígitos, com DDI. */
  telefone: string | null;
  leadId: string | null;
  leadStatus: string | null;
  parceiro: ParceiroDaConversa | null;
  ultimaEm: string;
  ultimaPrevia: string;
  ultimaAutor: AutorMensagem;
  ultimaEntrega: string | null;
  naoLidas: number;
  esperando: boolean;
  ultimaEntradaEm: string | null;
  janelaFechaEm: string | null;
  resolvidaEm: string | null;
  /** Fora da lista principal (em "Arquivadas") até o cliente escrever de novo. */
  arquivada: boolean;
  /** O assistente está ligado nesta conversa (só na lista do número do consultor). */
  assistente?: boolean;
  /** Cursor da paginação (texto exato do Postgres, sem perder microssegundos). */
  cursor: string;
};

export type MensagemInbox = {
  /** "i:<uuid>" (interação de lead) ou "a:<uuid>" (whatsapp_avulsas). */
  id: string;
  entrada: boolean;
  autor: AutorMensagem;
  autorNome: string | null;
  texto: string | null;
  criadoEm: string;
  /** null = enviada (o Meta aceitou), "enviando", "delivered", "read", "played" (ouviu o áudio) ou "failed". */
  entrega: string | null;
  entregaErro: string | null;
  midia: { id: string; mime: string; nome: string | null } | null;
  /** Áudio da biblioteca, com a voz do Gabriel (o texto é o que ele diz). */
  audio: AudioId | null;
  /** Mensagem automática (Heloísa, modelo, lembrete). */
  automatica: boolean;
  /** Id que o navegador mandou no envio pela tela (casa a mensagem otimista). */
  clientId: string | null;
  cursor: string;
};

export type LeadDaConversa = {
  id: string;
  nome: string;
  status: string;
  whatsapp: string | null;
  consultorId: string | null;
  consultorNome: string | null;
  produto: string;
};

export type { NumeroInbox } from "./numeros";
