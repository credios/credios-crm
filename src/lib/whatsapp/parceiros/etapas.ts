// Etapas da conversa da Heloísa com quem é ou quer ser parceiro. Puro: a ficha
// do parceiro e a caixa de entrada podem usar os rótulos.
//
// "Remuneração e benefícios" sai junto da pergunta do canal (uma pergunta por
// mensagem), e "contrato emitido" já nasce em "aguardando_senha": o e-mail do
// contrato e o da senha são o mesmo.

export const ETAPAS_CONVERSA = [
  /** Cliente em atendimento falou em parceria: falta saber de qual assunto se trata. */
  "identificacao",
  "apresentacao",
  "produto",
  "canal",
  /** Preferiu preencher no portal. */
  "link",
  "coleta",
  "confirmacao",
  "aguardando_senha",
  "aguardando_assinatura",
  "ativo",
] as const;

export type EtapaConversa = (typeof ETAPAS_CONVERSA)[number];

export const ETAPA_CONVERSA_LABEL: Record<EtapaConversa, string> = {
  identificacao: "Confirmando o assunto",
  apresentacao: "Primeiro contato",
  produto: "Escolhendo o produto",
  canal: "Escolhendo como se cadastrar",
  link: "Link do cadastro enviado",
  coleta: "Informando os dados",
  confirmacao: "Conferindo os dados",
  aguardando_senha: "Falta criar a senha",
  aguardando_assinatura: "Falta assinar o contrato",
  ativo: "Parceria ativa",
};

export type SituacaoConversa = "ativa" | "humano" | "parou" | "concluida";

export const SITUACAO_CONVERSA_LABEL: Record<SituacaoConversa, string> = {
  ativa: "Com a Heloísa",
  humano: "Com a equipe",
  parou: "Pediu para parar",
  concluida: "Encerrada",
};

export function lerEtapa(v: string): EtapaConversa {
  return (ETAPAS_CONVERSA as readonly string[]).includes(v) ? (v as EtapaConversa) : "apresentacao";
}

/** Já tem cadastro: a conversa é sobre acesso, contrato e dúvidas. */
export function etapaDeCadastrado(e: EtapaConversa): boolean {
  return e === "aguardando_senha" || e === "aguardando_assinatura" || e === "ativo";
}
