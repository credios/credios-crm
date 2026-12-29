export const ESTADOS_CIVIS = [
  "Solteiro(a)",
  "Casado(a)",
  "Divorciado(a)",
  "Viúvo(a)",
  "União Estável",
] as const;

export const OCUPACOES = [
  "CLT",
  "Autônomo",
  "Empresário",
  "Servidor Público",
  "Aposentado",
  "Outro",
] as const;

export const OBJETIVOS_CREDITO = [
  "Quitar Dívidas",
  "Capital de Giro",
  "Investimento",
  "Reforma",
  "Outro",
] as const;

export const TIPOS_IMOVEL = [
  "Casa",
  "Apartamento",
  "Comercial",
  "Terreno",
  "Rural",
] as const;

export const SITUACOES_IMOVEL = [
  "Quitado",
  "Financiado",
  "Em Inventário",
  "Outro",
] as const;

export const TIPOS_PESSOA = ["Pessoa Física", "Pessoa Jurídica"] as const;


export const UFS = [
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA",
  "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN",
  "RO", "RR", "RS", "SC", "SE", "SP", "TO",
] as const;

export const STATUS_LEAD_LABEL: Record<string, string> = {
  novo: "Novo",
  aguardando_resposta: "Aguardando resposta",
  reuniao_agendada: "Reunião agendada",
  conversa_inicial: "Conversa inicial",
  aguardando_documentacao: "Aguardando documentação",
  documentacao_enviada: "Documentação enviada",
  aguardando_cadastro: "Aguardando Cadastro",
  em_negociacao: "Em negociação",
  fechado: "Fechado",
  perdido: "Perdido",
  desqualificado: "Desqualificado",
};

// Motivos pra DESQUALIFICAR um lead — quando ele já entra fora da
// política ou sem condições básicas. É um "não-qualificado a priori":
// imóvel/renda/localização/restrições não cabem na nossa esteira.
export const MOTIVOS_DESQUALIFICACAO = [
  "Imóvel não atende critérios",
  "Renda insuficiente",
  "Localização fora da política",
  "LTV muito alto",
  "Crédito abaixo do mínimo",
  "Restrições no nome",
  "Documentação irregular",
  "Lead duplicado",
  "Dados incorretos / falsos",
  "Outro",
] as const;

// Motivos pra marcar um lead como PERDIDO — ele era qualificado e
// chegou a entrar no funil, mas não fechou. Diferente de desqualificado:
// aqui já houve esforço comercial.
export const MOTIVOS_PERDIDO = [
  "Cliente desistiu",
  "Taxa não competitiva",
  "Já fechou com concorrente",
  "Sem retorno após várias tentativas",
  "Sem resposta",
  "Mudou de planos",
  "Outro",
] as const;

export const BANCOS_PARCEIROS = [
  "Bradesco",
  "Itaú",
  "Santander",
  "C6",
  "Banco Inter",
  "Galleria",
  "Cashme",
  "Creditas",
  "Banco Bari",
  "Daycoval",
  // Fundo próprio (entidade separada da Credios) — entra como mais um
  // financiador no fechamento, igual aos bancos.
  "MUSASHI FIDC",
] as const;

export const STATUS_PROPOSTA_BANCO_LABEL: Record<string, string> = {
  enviado: "Enviado",
  em_analise: "Em análise",
  aprovado: "Aprovado",
  recusado: "Recusado",
  pendencia: "Pendência",
  proposta_emitida: "Proposta emitida",
};


