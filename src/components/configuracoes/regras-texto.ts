/**
 * Textos das regras de roteamento em linguagem simples (auditoria de UX, 6.1):
 * "Revezar entre consultores", "Deixar sem dono (triagem manual)", sem "pool"
 * nem "round-robin". Dado puro, para a lista e os testes.
 */
import { formatBrlInteiro } from "@/lib/formatters/currency";
import { PRODUTO_LABEL_CURTO, type Produto } from "@/lib/produtos";
import type { AcaoTipo, RuleCondicoes } from "@/lib/routing/types";

/** Rótulos das três ações, usados no editor e na lista. */
export const ACAO_ROTULO: Record<AcaoTipo, string> = {
  atribuir_usuario: "Atribuir a uma pessoa",
  round_robin_grupo: "Revezar entre consultores",
  pool_nao_atribuido: "Deixar sem dono (triagem manual)",
};

const reais = (centavos: number) => formatBrlInteiro(centavos);

function dataBr(iso: string): string {
  return iso.split("-").reverse().join("/");
}

export function resumirCondicoes(c: RuleCondicoes): string {
  const partes: string[] = [];
  if (c.produto_in?.length) {
    partes.push(
      `produto: ${c.produto_in.map((p) => PRODUTO_LABEL_CURTO[p as Produto] ?? p).join(", ")}`,
    );
  }
  if (c.perfil_in?.length) partes.push(`perfil: ${c.perfil_in.map((p) => (p === "padrao" ? "Padrão" : p)).join(", ")}`);
  if (c.valor_credito_min != null) partes.push(`crédito a partir de ${reais(c.valor_credito_min)}`);
  if (c.valor_credito_max != null) partes.push(`crédito até ${reais(c.valor_credito_max)}`);
  if (c.valor_imovel_min != null) partes.push(`imóvel a partir de ${reais(c.valor_imovel_min)}`);
  if (c.valor_imovel_max != null) partes.push(`imóvel até ${reais(c.valor_imovel_max)}`);
  if (c.estado_in?.length) partes.push(`UF: ${c.estado_in.join(", ")}`);
  if (c.origem_in?.length) partes.push(`origem: ${c.origem_in.join(", ")}`);
  if (c.tipo_imovel_in?.length) partes.push(`tipo de imóvel: ${c.tipo_imovel_in.join(", ")}`);
  if (c.horario_comercial != null) {
    partes.push(c.horario_comercial ? "no horário comercial" : "fora do horário comercial");
  }
  if (c.valida_ate) partes.push(`vale até ${dataBr(c.valida_ate)}`);
  return partes.length === 0 ? "qualquer lead (sem condições)" : partes.join(" · ");
}

export function resumirAcao(
  acao: AcaoTipo,
  parametros: Record<string, unknown> | null,
  usuarios: { id: string; nome: string }[],
): string {
  const nomes = new Map(usuarios.map((u) => [u.id, u.nome]));
  switch (acao) {
    case "atribuir_usuario": {
      const id = (parametros?.usuario_id as string) || null;
      return id ? `atribui a ${nomes.get(id) ?? "um usuário que não está mais ativo"}` : "atribui (falta escolher a pessoa)";
    }
    case "round_robin_grupo": {
      const grupo = (parametros?.grupo_usuarios as string[] | undefined) ?? [];
      if (grupo.length === 0) return "reveza entre consultores (falta escolher quem)";
      const lista = grupo.map((id) => nomes.get(id) ?? "usuário inativo");
      return `reveza entre ${lista.join(", ")}`;
    }
    case "pool_nao_atribuido":
      return "deixa sem dono (triagem manual)";
  }
}

/**
 * O motor devolve o nome da regra, ou "pool_default" quando nenhuma se
 * aplicou, ou "<regra> → pool (nenhum usuário elegível)". Traduz os dois
 * últimos para o que o admin entende.
 */
export function descreverRegraAplicada(regraAplicada: string): string {
  if (regraAplicada === "pool_default") return "Nenhuma regra se aplicou";
  return regraAplicada.replace(
    / → pool \(nenhum usuário elegível\)$/,
    " (sem consultor elegível no momento)",
  );
}
