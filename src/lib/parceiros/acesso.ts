/**
 * Quem pode o quê no módulo de parceiros (plano de 04/12/2026, seção 2).
 * Puro (sem banco) — as rotas e páginas decidem a partir daqui e os testes
 * cobrem a matriz inteira.
 *
 *   admin    → tudo (inclusive valores, % fora do padrão e contra-assinatura)
 *   gerente  → vê e gere todos, atribui; sem valores nem contra-assinatura
 *   módulo   → a própria carteira: cadastra, edita, emite contrato (% padrão)
 *   sem módulo → nada (vê só o nome do parceiro no lead)
 */
import type { Perfil } from "@/lib/auth/types";

export type UsuarioModulo = {
  id: string;
  perfil: Perfil;
  ativo?: boolean;
  moduloParceiros?: boolean | null;
};

type ParceiroDono = { consultorId: string | null };

const ehAdmin = (u: UsuarioModulo) => u.perfil === "admin";
const ehGestor = (u: UsuarioModulo) => u.perfil === "admin" || u.perfil === "gerente";

/** Tem o módulo de parceiros? Admin e gerente sempre; os demais pela chave. */
export function temModuloParceiros(u: UsuarioModulo | null | undefined): boolean {
  if (!u || u.ativo === false) return false;
  return ehGestor(u) || u.moduloParceiros === true;
}

/** Vê todos os parceiros (e a triagem), não só a própria carteira. */
export function veTodosOsParceiros(u: UsuarioModulo | null | undefined): boolean {
  return !!u && u.ativo !== false && ehGestor(u);
}

/** Pode abrir a ficha deste parceiro. */
export function podeVerParceiro(u: UsuarioModulo | null | undefined, p: ParceiroDono): boolean {
  if (!temModuloParceiros(u)) return false;
  return veTodosOsParceiros(u) || p.consultorId === u!.id;
}

/** Editar dados, registrar contato, convidar ao portal, emitir contrato. */
export function podeGerirParceiro(u: UsuarioModulo | null | undefined, p: ParceiroDono): boolean {
  return podeVerParceiro(u, p);
}

export function podeCadastrarParceiro(u: UsuarioModulo | null | undefined): boolean {
  return temModuloParceiros(u);
}

/** Atribuir, transferir e fazer a triagem. */
export function podeAtribuirParceiros(u: UsuarioModulo | null | undefined): boolean {
  return veTodosOsParceiros(u);
}

/** Percentual de comissão fora do padrão, PIX e gestão comercial. */
export function podeDefinirComercial(u: UsuarioModulo | null | undefined): boolean {
  return !!u && u.ativo !== false && ehAdmin(u);
}

/** Valores: valor liberado das indicações e valor das comissões. */
export function podeVerValoresDeParceiro(u: UsuarioModulo | null | undefined): boolean {
  return !!u && u.ativo !== false && ehAdmin(u);
}

/** Situação da comissão (prevista, a pagar, paga, vencimento), sem valor. */
export function podeVerSituacaoDaComissao(
  u: UsuarioModulo | null | undefined,
  p: ParceiroDono,
): boolean {
  return podeVerParceiro(u, p);
}

/** Contra-assinatura, cancelamento de contrato assinado e comissões: admin. */
export function podeAdministrarContratos(u: UsuarioModulo | null | undefined): boolean {
  return !!u && u.ativo !== false && ehAdmin(u);
}

/** Usuário que pode ser responsável por parceiros (recebe carteira e leads). */
export function podeSerResponsavel(u: UsuarioModulo | null | undefined): boolean {
  return temModuloParceiros(u) && u!.perfil !== "marketing";
}
