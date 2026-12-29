import { dentroHorarioComercial } from "@/lib/horario-comercial";
import { calcularPerfil, familiaPerfil } from "@/lib/leads/perfil";
import { PRODUTO_PADRAO } from "@/lib/produtos";

import type { RoutingContext, RoutingRule, RuleCondicoes } from "./types";

const DIA_BRT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" });

/** A regra ainda vale nesse instante? Sem prazo = sempre. */
export function dentroDaValidade(validaAte: string | undefined, agora: Date = new Date()): boolean {
  return !validaAte || DIA_BRT.format(agora) <= validaAte;
}

/**
 * Regra de cobertura temporária: ativa, atribui a um usuário e tem SÓ o prazo
 * como condição. As regras chegam em ordem de prioridade.
 */
export function regraDeCobertura(rules: RoutingRule[], agora: Date = new Date()): RoutingRule | null {
  return (
    rules.find(
      (r) =>
        r.ativa &&
        r.acao === "atribuir_usuario" &&
        Object.keys(r.condicoes).join() === "valida_ate" &&
        dentroDaValidade(r.condicoes.valida_ate, agora),
    ) ?? null
  );
}

/**
 * Avalia se TODAS as condições da regra batem com o contexto do lead.
 * Lista vazia = bate sempre (regra fallback). Valor ausente no lead com
 * condição min/max definida = NÃO bate (lead não tem como atender o critério).
 */
export function matchesConditions(
  ctx: RoutingContext,
  conds: RuleCondicoes,
): boolean {
  if (
    conds.valor_credito_min != null &&
    (ctx.valorCreditoCentavos == null ||
      ctx.valorCreditoCentavos < conds.valor_credito_min)
  ) {
    return false;
  }
  if (
    conds.valor_credito_max != null &&
    (ctx.valorCreditoCentavos == null ||
      ctx.valorCreditoCentavos > conds.valor_credito_max)
  ) {
    return false;
  }
  if (
    conds.valor_imovel_min != null &&
    (ctx.valorImovelCentavos == null ||
      ctx.valorImovelCentavos < conds.valor_imovel_min)
  ) {
    return false;
  }
  if (
    conds.valor_imovel_max != null &&
    (ctx.valorImovelCentavos == null ||
      ctx.valorImovelCentavos > conds.valor_imovel_max)
  ) {
    return false;
  }
  if (conds.estado_in?.length) {
    if (!ctx.estado || !conds.estado_in.includes(ctx.estado)) return false;
  }
  if (conds.origem_in?.length) {
    if (!ctx.origem || !conds.origem_in.includes(ctx.origem)) return false;
  }
  if (conds.tipo_imovel_in?.length) {
    if (!ctx.tipoImovel || !conds.tipo_imovel_in.includes(ctx.tipoImovel))
      return false;
  }
  if (conds.produto_in?.length) {
    if (!conds.produto_in.includes(ctx.produto ?? PRODUTO_PADRAO)) return false;
  }
  if (conds.perfil_in?.length) {
    const perfil = calcularPerfil(ctx);
    if (!perfil || !conds.perfil_in.includes(familiaPerfil(perfil))) return false;
  }
  if (!dentroDaValidade(conds.valida_ate, ctx.agora)) return false;
  if (conds.horario_comercial != null) {
    const dentro = ctx.horarioComercial ?? dentroHorarioComercial();
    if (conds.horario_comercial !== dentro) return false;
  }
  return true;
}
