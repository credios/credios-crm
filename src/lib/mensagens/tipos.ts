// Tipos do painel de mensagens prontas (servidor e tela).

import type { SituacaoId } from "./catalogo";

export type MensagemDoPainel = {
  id: string;
  nome: string;
  situacao: SituacaoId;
  /** Marcada para a etapa em que o lead está. */
  daEtapa: boolean;
  quandoUsar: string | null;
  dica: string | null;
  /** Já com os dados do cliente. Link por cliente entra como aviso; o real é feito na hora. */
  texto: string;
  levaLink: boolean;
  /** Por que não serve para este cliente. */
  bloqueio: string | null;
};

/** A mensagem que uma ação vai usar (Próximo passo e linha da Minha mesa). */
export type MensagemDaAcao = Pick<MensagemDoPainel, "id" | "nome" | "texto" | "levaLink">;

export type SugestaoDoPainel = {
  mensagemId: string | null;
  motivo: string;
  abrirEm: SituacaoId | null;
};

export type PainelMensagens = {
  leadId: string;
  leadNome: string;
  whatsapp: string | null;
  statusRotulo: string;
  podeRegistrar: boolean;
  isAdmin: boolean;
  /** A tarefa aberta e a mensagem dela, para o servidor recusar aba antiga. */
  tarefa: { chave: string; mensagemId: string | null } | null;
  /** O cliente escreveu por último (ISO). */
  esperandoDesde: string | null;
  sugestao: SugestaoDoPainel | null;
  mensagens: MensagemDoPainel[];
  /** ISO. Painel velho ("Bom dia" à tarde) é buscado de novo ao abrir. */
  geradoEm: string;
};
