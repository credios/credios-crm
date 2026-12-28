import "server-only";

import { and, eq, gt } from "drizzle-orm";

import { parceiroConversas, parceiros } from "../../../db/schema";
import { db } from "@/lib/db";
import { portalParceiroUrl } from "@/lib/portal-parceiro/email";
import { gerarToken, hashToken } from "@/lib/portal-parceiro/tokens";
import { chaveDoTelefone, type DadosCadastro } from "@/lib/validators/cadastro-parceiro";

import type { ResultadoCadastro } from "./cadastro";

// Link do cadastro que a Heloísa manda na conversa. O endereço leva só um
// código aleatório; telefone e dados já informados ficam no banco, na linha da
// conversa, e do código guardamos apenas o hash.

const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;

/** Endereço completo, válido por 7 dias. Gerar outro invalida o anterior. */
export async function criarLinkCadastro(conversaId: string): Promise<string> {
  const { token, hash } = gerarToken();
  const [conversa] = await db
    .update(parceiroConversas)
    .set({
      tokenHash: hash,
      tokenExpiraEm: new Date(Date.now() + VALIDADE_MS),
      atualizadoEm: new Date(),
    })
    .where(eq(parceiroConversas.id, conversaId))
    .returning({ id: parceiroConversas.id });
  if (!conversa) throw new Error("Conversa não encontrada para gerar o link do cadastro.");
  return portalParceiroUrl(`/cadastro/${token}`);
}

export type LinkCadastro = {
  conversaId: string;
  /** Como veio do WhatsApp: é o telefone do cadastro, a pessoa não troca. */
  telefone: string;
  dados: Partial<DadosCadastro>;
};

function textoOuNada(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : undefined;
}

/** Só os campos do cadastro, e só no tipo certo: o jsonb da conversa guarda mais coisa. */
function dadosDaConversa(bruto: unknown): Partial<DadosCadastro> {
  const d = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const dados: Partial<DadosCadastro> = {};
  for (const campo of [
    "nome",
    "email",
    "documento",
    "empresa",
    "representanteNome",
    "representanteCpf",
    "segmento",
    "cidade",
    "estado",
  ] as const) {
    const v = textoOuNada(d[campo]);
    if (v) dados[campo] = v;
  }
  const atividade = d.atividadeIntermediacao;
  if (atividade === "sim" || atividade === "nao" || atividade === "nao_sei") {
    dados.atividadeIntermediacao = atividade;
  }
  if (Array.isArray(d.produtos)) {
    const produtos = (["CGI", "CONDOMINIO"] as const).filter((p) => (d.produtos as unknown[]).includes(p));
    if (produtos.length > 0) dados.produtos = produtos;
  }
  return dados;
}

/** Null se o código não existe, venceu ou já foi usado (as três coisas dão na mesma tela). */
export async function lerLinkCadastro(token: string): Promise<LinkCadastro | null> {
  // Formato de `gerarToken`: 32 bytes em base64url.
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [c] = await db
    .select({
      conversaId: parceiroConversas.id,
      telefone: parceiroConversas.telefone,
      dados: parceiroConversas.dados,
    })
    .from(parceiroConversas)
    .where(
      and(eq(parceiroConversas.tokenHash, hashToken(token)), gt(parceiroConversas.tokenExpiraEm, new Date())),
    )
    .limit(1);
  return c ? { ...c, dados: dadosDaConversa(c.dados) } : null;
}

/**
 * Cadastro enviado: o link deixa de valer e a conversa segue de onde o cadastro
 * parou. Só o primeiro envio muda a conversa (o hash some no mesmo comando).
 */
export async function concluirLinkCadastro(token: string, r: ResultadoCadastro): Promise<void> {
  const agora = new Date();
  const comPessoa = (motivo: string) =>
    ({ situacao: "humano", humanoDesde: agora, humanoMotivo: motivo }) as const;

  let mudanca: Partial<typeof parceiroConversas.$inferInsert>;
  if (r.tipo === "criado" || r.tipo === "completado") {
    mudanca = { parceiroId: r.parceiroId, etapa: "aguardando_senha" };
  } else if (r.tipo === "conflito") {
    mudanca = comPessoa("Cadastro com dados diferentes dos que já temos");
  } else if (r.situacao === "suspenso" || r.situacao === "encerrado") {
    mudanca = comPessoa(`Já é parceiro, com o cadastro ${r.situacao}`);
  } else {
    // Já é parceiro. A conversa só fica ligada ao cadastro se o telefone for o
    // dele: saber o CPF e o e-mail de alguém não basta para falar em seu nome.
    const [[p], [c]] = await Promise.all([
      db.select({ whatsapp: parceiros.whatsapp }).from(parceiros).where(eq(parceiros.id, r.parceiroId)).limit(1),
      db
        .select({ telefone: parceiroConversas.telefone })
        .from(parceiroConversas)
        .where(eq(parceiroConversas.tokenHash, hashToken(token)))
        .limit(1),
    ]);
    const fone = chaveDoTelefone(c?.telefone);
    mudanca =
      fone && fone === chaveDoTelefone(p?.whatsapp)
        ? { parceiroId: r.parceiroId, etapa: r.situacao === "ativo" ? "ativo" : "aguardando_senha" }
        : comPessoa("Já é parceiro, com outro WhatsApp no cadastro");
  }

  await db
    .update(parceiroConversas)
    .set({
      ...mudanca,
      // Etapa nova: os lembretes da anterior não contam mais.
      lembretes: 0,
      ultimoLembreteEm: null,
      tokenHash: null,
      tokenExpiraEm: null,
      atualizadoEm: agora,
    })
    .where(eq(parceiroConversas.tokenHash, hashToken(token)));
}
