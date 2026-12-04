/**
 * Regras puras da carteira de parceiros (plano de 04/12/2026, seção 3).
 * Sem banco — testadas em tests/parceiros-carteira.test.ts.
 */
import { podeSerResponsavel, type UsuarioModulo } from "./acesso";

/** Nome da "regra" gravado no evento de atribuição do lead. */
export const REGRA_CARTEIRA = "Carteira do parceiro";

/**
 * O lead do parceiro vai para o responsável? Só se ele estiver ativo, puder
 * ter carteira e — no condomínio — a configuração mandar para o responsável.
 */
export function decidirResponsavel(input: {
  responsavel: (UsuarioModulo & { ativo: boolean }) | null;
  produto: string | null | undefined;
  config: { condominioParaResponsavel: boolean };
}): string | null {
  const { responsavel, produto, config } = input;
  if (!responsavel || !responsavel.ativo) return null;
  if (!podeSerResponsavel(responsavel)) return null;
  if (produto === "CONDOMINIO" && !config.condominioParaResponsavel) return null;
  return responsavel.id;
}

/**
 * Etapas em que o lead acompanha o parceiro numa transferência. Daí em diante
 * (documentação enviada, cadastro, negociação) o cliente e o banco já se
 * relacionam com quem atende — o lead fica com essa pessoa.
 */
export const STATUS_LEAD_ACOMPANHA_PARCEIRO = [
  "novo",
  "conversa_inicial",
  "reuniao_agendada",
  "aguardando_resposta",
  "aguardando_documentacao",
] as const;

export const STATUS_LEAD_ENCERRADO = ["fechado", "perdido", "desqualificado"] as const;

/** Um lead aberto do parceiro vai junto para o novo responsável? (padrão) */
export function leadAcompanhaTransferencia(status: string): boolean {
  return (STATUS_LEAD_ACOMPANHA_PARCEIRO as readonly string[]).includes(status);
}

export function leadEncerrado(status: string): boolean {
  return (STATUS_LEAD_ENCERRADO as readonly string[]).includes(status);
}
