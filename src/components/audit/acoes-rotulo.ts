/**
 * Nomes das ações e dos tipos de recurso da auditoria em português claro. A
 * trilha grava a chave técnica ("lead_status_mudou"); a tela mostra o que ela
 * quer dizer. Chave sem rótulo cai num texto legível, nunca na chave crua.
 */
const ACAO_ROTULO: Record<string, string> = {
  login: "Entrou no sistema",
  logout: "Saiu do sistema",
  lead_visualizado: "Viu um lead",
  lead_editado: "Editou um lead",
  lead_criado: "Criou um lead",
  lead_criado_manual: "Criou um lead à mão",
  lead_criado_portal_parceiro: "Lead indicado por parceiro",
  lead_atribuido: "Atribuiu um lead",
  lead_status_mudou: "Mudou a etapa de um lead",
  lead_excluido: "Excluiu um lead",
  reuniao_desfecho: "Registrou uma reunião",
  reuniao_horario_mudou: "Mudou o horário de uma reunião",
  usuario_criado: "Convidou um usuário",
  usuario_editado: "Editou um usuário",
  usuario_excluido: "Excluiu um usuário",
  regra_criada: "Criou uma regra de roteamento",
  regra_editada: "Editou uma regra de roteamento",
  regra_excluida: "Excluiu uma regra de roteamento",
  status_criado: "Criou uma etapa do funil",
  status_editado: "Editou uma etapa do funil",
  status_excluido: "Excluiu uma etapa do funil",
  perfil_editado: "Editou o próprio perfil",
  senha_atualizada: "Trocou a senha",
  mfa_desativado: "Desativou o 2FA",
  score_solicitado: "Pediu o score de um lead",
  score_consultado: "Consultou o score de um lead",
  score_solicitacao_aprovada: "Aprovou uma solicitação de score",
  score_solicitacao_recusada: "Recusou uma solicitação de score",
  duplicidade_resolvida: "Resolveu uma duplicidade",
  pre_analise_gerada: "Gerou a pré-análise de crédito",
  link_condominio_gerado: "Gerou o link de simulação de um condomínio",
  link_condominio_atualizado: "Mudou as taxas do link de um condomínio",
  link_condominio_desativado: "Desativou o link de simulação de um condomínio",
  passo_a_passo_gerado: "Baixou o passo a passo de um condomínio",
  parceiro_criado: "Cadastrou um parceiro",
  parceiro_editado: "Editou um parceiro",
  parceiro_convidado_portal: "Convidou um parceiro para o portal",
  parceiro_portal_convite_em_lote: "Convidou parceiros para o portal em lote",
  parceiro_contrato_contra_assinado: "Contra-assinou um contrato de parceria",
  parceiro_contrato_cancelado: "Cancelou um contrato de parceria",
  parceiro_comissao_paga: "Registrou o pagamento de uma comissão",
  relatorio_acessado: "Abriu um relatório",
  relatorios_atualizados: "Atualizou os dados dos relatórios",
  cadencia_copiada: "Copiou as cadências do CGI",
  whatsapp_proativo_falha_alerta: "Alerta de queda nos envios do WhatsApp",
  whatsapp_numero_conectado: "Conectou um número de WhatsApp ao CRM",
  whatsapp_conversa_devolvida: "Devolveu uma conversa de parceiro para a Heloísa",
};

const RECURSO_ROTULO: Record<string, string> = {
  lead: "Lead",
  usuario: "Usuário",
  regra_roteamento: "Regra de roteamento",
  mensagem_template: "Mensagem pronta",
  sla_alertas: "Alerta de atraso",
  sessao: "Sessão",
  parceiro: "Parceiro",
  status_lead_config: "Etapa do funil",
};

function humanizar(chave: string): string {
  const texto = chave.replace(/_+/g, " ").trim();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function rotuloDaAcao(chave: string): string {
  return ACAO_ROTULO[chave] ?? humanizar(chave);
}

export function rotuloDoRecurso(chave: string): string {
  return RECURSO_ROTULO[chave] ?? humanizar(chave);
}

/** Tipos de recurso que o filtro oferece. */
export const RECURSOS_DO_FILTRO = [
  "lead",
  "usuario",
  "regra_roteamento",
  "mensagem_template",
  "sla_alertas",
  "sessao",
] as const;
