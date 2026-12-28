// Vocabulário do módulo de Parceiros. Pipeline deliberadamente enxuto: B2B
// não precisa dos 10 status de cliente. A lista é a tela principal; o quadro
// existe só para os prospects (plano de 04/12/2026, 5.1).
//
// Emitir o contrato pelo CRM manda convite + contrato juntos, então
// "convidado_portal" passou a ser "Contrato enviado"; assinar → "ativo".

export const PARCEIRO_STATUS = [
  "novo",
  "em_contato",
  "reuniao",
  "proposta_enviada",
  "convidado_portal",
  "ativo",
  "perdido",
  "encerrado",
] as const;

export type ParceiroStatus = (typeof PARCEIRO_STATUS)[number];

export const PARCEIRO_STATUS_LABEL: Record<ParceiroStatus, string> = {
  novo: "Novo",
  em_contato: "Em contato",
  reuniao: "Reunião",
  proposta_enviada: "Proposta enviada",
  convidado_portal: "Contrato enviado",
  ativo: "Ativo",
  perdido: "Perdido",
  encerrado: "Encerrado",
};

/** Estágios de prospect (antes de virar parceiro ativo) — o quadro. */
export const PARCEIRO_STATUS_PROSPECT = [
  "novo",
  "em_contato",
  "reuniao",
  "proposta_enviada",
  "convidado_portal",
] as const satisfies readonly ParceiroStatus[];

export const PARCEIRO_MOTIVOS_ENCERRAMENTO = [
  "pedido_parceiro",
  "inatividade",
  "descumprimento",
  "outro",
] as const;

export const PARCEIRO_MOTIVO_ENCERRAMENTO_LABEL: Record<
  (typeof PARCEIRO_MOTIVOS_ENCERRAMENTO)[number],
  string
> = {
  pedido_parceiro: "A pedido do parceiro",
  inatividade: "Sem indicações",
  descumprimento: "Descumprimento do contrato",
  outro: "Outro",
};

// Os mesmos 6 perfis da página /parceiros do site (+ outro).
export const PARCEIRO_SEGMENTOS = [
  "corretor",
  "imobiliaria",
  "contador",
  "advogado",
  "assessor",
  "correspondente",
  "administradora",
  "sindico",
  "outro",
] as const;

export type ParceiroSegmento = (typeof PARCEIRO_SEGMENTOS)[number];

export const PARCEIRO_SEGMENTO_LABEL: Record<ParceiroSegmento, string> = {
  corretor: "Corretor de imóveis",
  imobiliaria: "Imobiliária",
  contador: "Contador",
  advogado: "Advogado",
  assessor: "Assessor de investimentos",
  correspondente: "Correspondente bancário",
  administradora: "Administradora de condomínios",
  sindico: "Síndico profissional",
  outro: "Outro",
};

export const PARCEIRO_ORIGENS = [
  "site",
  "heloisa",
  "portal",
  "indicacao",
  "prospeccao",
  "evento",
  "outro",
] as const;

export const PARCEIRO_ORIGEM_LABEL: Record<(typeof PARCEIRO_ORIGENS)[number], string> = {
  site: "Site",
  heloisa: "WhatsApp (Heloísa)",
  portal: "Cadastro no portal",
  indicacao: "Indicação",
  prospeccao: "Prospecção ativa",
  evento: "Evento",
  outro: "Outro",
};

export const PARCEIRO_MOTIVOS_PERDA = [
  "sem_interesse",
  "sem_resposta",
  "perfil_inadequado",
  "concorrente",
  "condicoes_nao_atenderam",
  "outro",
] as const;

export const PARCEIRO_MOTIVO_PERDA_LABEL: Record<(typeof PARCEIRO_MOTIVOS_PERDA)[number], string> = {
  sem_interesse: "Sem interesse",
  sem_resposta: "Sem resposta",
  perfil_inadequado: "Perfil inadequado",
  concorrente: "Fechou com concorrente",
  condicoes_nao_atenderam: "Condições não atenderam",
  outro: "Outro",
};

export const PARCEIRO_INTERACAO_TIPOS = [
  "ligacao",
  "whatsapp",
  "email",
  "reuniao",
  "anotacao",
] as const;

export const PARCEIRO_INTERACAO_LABEL: Record<string, string> = {
  ligacao: "Ligação",
  whatsapp: "WhatsApp",
  email: "E-mail",
  reuniao: "Reunião",
  anotacao: "Anotação",
  mudanca_status: "Mudança de status",
  mudanca_atribuicao: "Atribuição",
  evento_sistema: "Sistema",
};

// ── Comissões (0051) ────────────────────────────────────────────────────────
export const COMISSAO_STATUS = ["prevista", "a_pagar", "paga", "cancelada"] as const;
export type ComissaoStatus = (typeof COMISSAO_STATUS)[number];

export const COMISSAO_STATUS_LABEL: Record<ComissaoStatus, string> = {
  prevista: "Prevista",
  a_pagar: "A pagar",
  paga: "Paga",
  cancelada: "Cancelada",
};

/** O CNPJ do parceiro já tem a atividade de intermediação? (declarado por ele) */
export const ATIVIDADE_INTERMEDIACAO = ["sim", "nao", "nao_sei"] as const;
export type AtividadeIntermediacao = (typeof ATIVIDADE_INTERMEDIACAO)[number];
export const ATIVIDADE_INTERMEDIACAO_LABEL: Record<AtividadeIntermediacao, string> = {
  sim: "Já tem",
  nao: "Ainda não tem",
  nao_sei: "Não sabe",
};
