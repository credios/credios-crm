// Porta do módulo: o webhook, a caixa de entrada e o cron só usam isto.
export {
  assumirConversaParceiro,
  devolverConversaParceiro,
  lembrarConversasParadas,
  processarConversaParceiro,
  registrarEntradaParceiro,
} from "./servico";
export type { EntradaParceiro, ResultadoEntradaParceiro } from "./tipos";
export { ETAPA_CONVERSA_LABEL, SITUACAO_CONVERSA_LABEL, type EtapaConversa, type SituacaoConversa } from "./etapas";
