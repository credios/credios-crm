// Regras puras do conector do Claude: quem entra e o que sai. Sem banco e sem
// Next, para poder ser testado (tests/mcp-regras.test.ts).
//
// Fora do conector, sempre: CPF, score, banco aprovador, valor liberado e
// comissão (decisão do owner, 2026-12-25).

import { isValidCpf } from "@/lib/formatters/cpf-cnpj";
import { isEventoSistema } from "@/lib/leads/interacao-tipos";
import { legendaSemMarcador } from "@/lib/whatsapp/inbox/regras";

import type { Perfil } from "@/lib/auth/types";

// ─── Quem entra ─────────────────────────────────────────────────────────────

/** Client IDs aceitos (MCP_OAUTH_CLIENT_ID, separados por vírgula). */
export function clientesPermitidos(env: string | undefined): string[] {
  return (env ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export type DadosDoToken = { usuarioId: string; sessaoId: string; clienteId: string; expiraEm: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Confere o conteúdo de um token já com a assinatura validada. Null = recusar.
 * O login comum do CRM não tem `client_id` e por isso não serve aqui.
 */
export function lerToken(
  claims: Record<string, unknown> | null | undefined,
  esperado: { emissor: string; clientes: string[] },
): DadosDoToken | null {
  if (!claims) return null;
  const { iss, role, client_id, sub, session_id, exp } = claims;
  if (iss !== esperado.emissor || role !== "authenticated") return null;
  if (typeof client_id !== "string" || !esperado.clientes.includes(client_id)) return null;
  if (typeof sub !== "string" || !UUID.test(sub)) return null;
  if (typeof session_id !== "string" || !UUID.test(session_id)) return null;
  if (typeof exp !== "number") return null;
  return { usuarioId: sub, sessaoId: session_id, clienteId: client_id, expiraEm: exp };
}

/**
 * Por que este usuário não pode usar o conector (null = pode).
 *
 * Só consultor, de propósito: o token do OAuth do Supabase não carrega a
 * verificação em duas etapas, então aceitar o admin (2FA obrigatório) seria um
 * jeito de entrar só com a senha. Pelo mesmo motivo, consultor que ligou o 2FA
 * fica de fora.
 */
export function motivoDeRecusa(u: { ativo: boolean; perfil: Perfil; tem2fa: boolean }): string | null {
  if (!u.ativo) return "Seu acesso ao CRM está desativado.";
  if (u.perfil !== "consultor") return "O conector do Claude está liberado só para consultores.";
  if (u.tem2fa) {
    return "Sua conta usa verificação em duas etapas, e o conector do Claude ainda não consegue conferi-la.";
  }
  return null;
}

// ─── O que sai ──────────────────────────────────────────────────────────────

const CPF_PONTUADO = /(?<!\d)\d{3}\.\d{3}\.\d{3}\s?[-–/]\s?\d{2}(?!\d)/g;
// Sem a pontuação certa só sai se os dígitos verificadores baterem: telefone
// digitado sem o +55 também tem 11 dígitos.
const CPF_SOLTO = /(?<!\d)\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[.\s/–-]?\d{2}(?!\d)/g;
// Score vai de 0 a 1000: três dígitos ou 1000. Ano e valor em reais ficam.
const SCORE = /\b(score|quod|serasa|pontua[cç][aã]o)\b([^\d\n]{0,40})(?:1000|\d{3})(?!\d|[.,]\d)/gi;
const SCORE_ANTES = /(?<![\d.,])(?:1000|\d{3})(?=\s+(?:pontos\s+)?(?:de|no|na)\s+(?:score|quod|serasa)\b)/gi;

/** Tira CPF e número de score de texto livre (conversa, anotação, evento). */
export function semDadosRestritos(texto: string | null | undefined): string | null {
  if (!texto) return null;
  return texto
    .replace(CPF_PONTUADO, "[CPF omitido]")
    .replace(CPF_SOLTO, (m) => (isValidCpf(m) ? "[CPF omitido]" : m))
    .replace(SCORE, "$1$2[omitido]")
    .replace(SCORE_ANTES, "[omitido]");
}

/** Foto e PDF viram uma etiqueta, com a legenda: o conector não abre arquivo. */
export function textoDaMensagem(
  conteudo: string | null,
  midia: { mime?: string; nome?: string | null } | null,
): string | null {
  if (!midia?.mime) return conteudo;
  const tipo =
    midia.mime === "application/pdf" ? "PDF" : midia.mime.startsWith("image/") ? "Foto" : "Arquivo";
  const legenda = legendaSemMarcador(conteudo);
  return `[${tipo}${midia.nome ? `: ${midia.nome}` : ""}]${legenda ? ` ${legenda}` : ""}`;
}

export function cortar(texto: string | null, max: number): string | null {
  if (!texto || texto.length <= max) return texto;
  return `${texto.slice(0, max).trimEnd()}… [texto cortado]`;
}

/**
 * Eventos do sistema que o conector mostra, pelo `metadata.kind` ("" = sem
 * kind). Lista fechada: evento novo fica de fora até alguém decidir. Ausentes
 * de propósito: score, cadastro do bureau e pré-análise de crédito.
 */
export const EVENTOS_PERMITIDOS = [
  "",
  "simulacao_gerada",
  "simulacao_fundo_gerada",
  "proposta_faixa_gerada",
  "link_condominio_gerado",
  "link_condominio_atualizado",
  "link_condominio_desativado",
  "avaliacao_simulacao",
  "valores_confirmados",
  "heloisa_atualizou_valores",
  "alerta_precisa_consultor",
  "alerta_pediu_atendente",
  "alerta_consultor_ausente",
  "alerta_documentos_completos",
  "reuniao_cliente_aguardou",
  "irpf_nao_declara",
  "piloto_ia",
  "piloto_ia_saiu",
  "piloto_escolheu_consultor",
  "piloto_explicacao",
  "piloto_conferencia",
  "piloto_lembrete",
] as const;

/** Assunto que não sai, em texto gerado pelo sistema: "Banco/proposta atualizado: X (aprovado)", "análise manual por score". */
const ASSUNTO_RESTRITO = /score|quod|comiss|valor liberado|banco/i;

/**
 * Barreira final, linha a linha, depois do filtro no banco. Vale para todo
 * registro automático (etapa, atribuição, evento). O que uma pessoa escreveu
 * passa: ali só CPF e número de score são trocados (`semDadosRestritos`).
 */
export function eventoPermitido(i: { tipo: string; conteudo: string | null; metadata: unknown }): boolean {
  if (!isEventoSistema(i.tipo)) return true;
  const kind = (i.metadata as { kind?: unknown } | null)?.kind ?? "";
  if (i.tipo === "evento_sistema" && !(EVENTOS_PERMITIDOS as readonly unknown[]).includes(kind)) return false;
  return !ASSUNTO_RESTRITO.test(i.conteudo ?? "");
}

/**
 * Para onde a tela de autorização pode mandar a pessoa de volta: só o Claude.
 * O Supabase já confere o endereço cadastrado; esta é a segunda trava.
 */
export function voltaPermitida(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && ["claude.ai", "claude.com"].includes(u.hostname);
  } catch {
    return false;
  }
}
