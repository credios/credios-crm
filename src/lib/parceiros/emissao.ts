import "server-only";

import { eq } from "drizzle-orm";

import { parceiroInteracoes, parceiros, parceiroUsuarios } from "../../../db/schema";
import { db } from "@/lib/db";
import { isValidCpf, limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { convidarParceiro, sincronizarEmailDeLogin } from "@/lib/portal-parceiro/conta";
import {
  COMISSAO_CGI_PADRAO_BPS,
  COMISSAO_CONDOMINIO_BPS,
  mesclarContratoPrevia,
  normalizarProdutos,
  type ProdutoContrato,
} from "@/lib/portal-parceiro/contrato/previa";
import { contratoVigente, garantirContratoPendente } from "@/lib/portal-parceiro/contrato/servico";
import { sendNovoContratoParceiroEmail } from "@/lib/portal-parceiro/email";
import { listaDeProdutos } from "@/lib/portal-parceiro/produtos-texto";

import { PARCEIRO_STATUS_PROSPECT } from "./constants";

// "Emitir contrato" pelo CRM (plano de 04/12/2026, 4.5): grava produtos e
// percentuais no cadastro, completa os dados que faltam, gera o contrato
// pendente (v6, montado pelos produtos) e avisa o parceiro — convite + contrato
// num e-mail só para quem ainda não tem login; "novo contrato" para quem tem.

export type EmissaoInput = {
  produtos: string[];
  /** null/ausente = manter o do cadastro. Só admin muda (a rota confere). */
  comissaoCgiBps?: number | null;
  comissaoCondominioBps?: number | null;
  /** Dados que faltam para o contrato, preenchidos no próprio diálogo. */
  dados?: {
    cpfCnpj?: string | null;
    email?: string | null;
    empresa?: string | null;
    representanteNome?: string | null;
    representanteCpf?: string | null;
  };
};

export type ResultadoEmissao =
  | { ok: true; contratoId: string; avisado: "convite" | "novo_contrato" | "nenhum" }
  | { ok: false; erro: string; faltando?: string[] };

/** O que falta no cadastro para gerar o contrato (lista legível). */
export function dadosFaltandoParaContrato(p: {
  email: string | null;
  cpfCnpj: string | null;
  empresa: string | null;
  representanteNome: string | null;
  representanteCpf: string | null;
}): string[] {
  const falta: string[] = [];
  const doc = limparDocumento(p.cpfCnpj);
  if (!p.email) falta.push("e-mail");
  if (doc.length !== 11 && doc.length !== 14) falta.push("CPF ou CNPJ");
  if (doc.length === 14) {
    if (!p.empresa?.trim()) falta.push("razão social da empresa");
    if (!p.representanteNome?.trim()) falta.push("nome de quem assina pela empresa");
    if (!isValidCpf(p.representanteCpf)) falta.push("CPF de quem assina pela empresa");
  }
  return falta;
}

export async function emitirContrato(
  parceiroId: string,
  input: EmissaoInput,
  autor: { id: string; nome: string; podeMudarIdentidade: boolean },
): Promise<ResultadoEmissao> {
  const produtos = normalizarProdutos(input.produtos);
  if (produtos.length === 0) return { ok: false, erro: "Marque pelo menos um produto." };

  const [p] = await db.select().from(parceiros).where(eq(parceiros.id, parceiroId)).limit(1);
  if (!p) return { ok: false, erro: "Parceiro não encontrado." };
  if (p.portalAcesso === "suspenso") {
    return { ok: false, erro: "O acesso deste parceiro ao portal está suspenso. Reative antes." };
  }
  if (p.status === "encerrado") {
    return { ok: false, erro: "Esta parceria está encerrada. Reabra antes de emitir contrato." };
  }

  // ── Dados que faltam (só preenche o que veio; identidade travada depois do convite) ──
  const set: Partial<typeof parceiros.$inferInsert> = {};
  const d = input.dados ?? {};
  const novoEmail = d.email?.trim().toLowerCase() || undefined;
  const novoDoc = d.cpfCnpj ? limparDocumento(d.cpfCnpj) || undefined : undefined;
  const novoRepCpf = d.representanteCpf ? d.representanteCpf.replace(/\D/g, "") || undefined : undefined;
  const mudaIdentidade =
    (novoEmail !== undefined && novoEmail !== p.email) ||
    (novoDoc !== undefined && novoDoc !== p.cpfCnpj) ||
    (d.representanteNome?.trim() && d.representanteNome.trim() !== p.representanteNome) ||
    (novoRepCpf !== undefined && novoRepCpf !== p.representanteCpf);
  if (mudaIdentidade && p.portalAcesso !== "sem_acesso" && !autor.podeMudarIdentidade) {
    return {
      ok: false,
      erro: "Este parceiro já tem acesso ao portal: e-mail, CPF/CNPJ e representante só o administrador altera.",
    };
  }
  if (novoRepCpf && !isValidCpf(novoRepCpf)) return { ok: false, erro: "CPF de quem assina inválido." };
  if (novoEmail !== undefined && novoEmail !== p.email) {
    const r = await sincronizarEmailDeLogin(parceiroId, novoEmail);
    if (!r.ok) return { ok: false, erro: r.erro };
    set.email = novoEmail;
  }
  if (novoDoc !== undefined) set.cpfCnpj = novoDoc;
  if (d.empresa?.trim()) set.empresa = d.empresa.trim();
  if (d.representanteNome?.trim()) set.representanteNome = d.representanteNome.trim();
  if (novoRepCpf !== undefined) set.representanteCpf = novoRepCpf;

  const faltando = dadosFaltandoParaContrato({
    email: set.email ?? p.email,
    cpfCnpj: set.cpfCnpj ?? p.cpfCnpj,
    empresa: set.empresa ?? p.empresa,
    representanteNome: set.representanteNome ?? p.representanteNome,
    representanteCpf: set.representanteCpf ?? p.representanteCpf,
  });
  if (faltando.length > 0) {
    return { ok: false, erro: `Falta preencher: ${faltando.join(", ")}.`, faltando };
  }

  // ── Produtos e percentuais ──
  set.produtosHabilitados = produtos;
  if (input.comissaoCgiBps !== undefined) set.comissaoPadraoBps = input.comissaoCgiBps;
  if (input.comissaoCondominioBps !== undefined) set.comissaoCondominioBps = input.comissaoCondominioBps;
  // Quem emite contrato tira o parceiro da fase de prospecção.
  if ((PARCEIRO_STATUS_PROSPECT as readonly string[]).includes(p.status)) {
    set.status = "convidado_portal";
    set.convidadoPortalEm = new Date();
  }
  set.updatedAt = new Date();
  await db.update(parceiros).set(set).where(eq(parceiros.id, parceiroId));

  const pendente = await garantirContratoPendente(parceiroId, { criar: true, emitidoPor: autor.id });
  if (!pendente.ok) return { ok: false, erro: pendente.erro };

  const cgi = input.comissaoCgiBps ?? p.comissaoPadraoBps ?? COMISSAO_CGI_PADRAO_BPS;
  const cond = input.comissaoCondominioBps ?? p.comissaoCondominioBps ?? COMISSAO_CONDOMINIO_BPS;
  const percentuais = produtos
    .map((x: ProdutoContrato) => (x === "CGI" ? `CGI ${cgi / 100}%` : `condomínio ${cond / 100}%`))
    .join(", ");
  await db.insert(parceiroInteracoes).values({
    parceiroId,
    autorId: autor.id,
    tipo: "evento_sistema",
    conteudo: `Contrato emitido por ${autor.nome}: ${listaDeProdutos(produtos)} (${percentuais}).`,
    metadata: { kind: "contrato_emitido", contratoId: pendente.id, produtos, cgi, cond },
  });

  // ── Aviso ao parceiro ──
  const [login] = await db
    .select({ senhaHash: parceiroUsuarios.senhaHash })
    .from(parceiroUsuarios)
    .where(eq(parceiroUsuarios.parceiroId, parceiroId))
    .limit(1);
  const email = set.email ?? p.email!;
  if (!login?.senhaHash) {
    const r = await convidarParceiro(parceiroId, autor.id, { contratoProdutos: produtos });
    if (!r.ok) return { ok: false, erro: `Contrato gerado, mas o convite falhou: ${r.erro}` };
    return { ok: true, contratoId: pendente.id, avisado: "convite" };
  }
  const vigente = await contratoVigente(parceiroId);
  const envio = await sendNovoContratoParceiroEmail({
    nome: p.nome,
    email,
    produtos,
    novaVersao: !!vigente,
  });
  return { ok: true, contratoId: pendente.id, avisado: envio.ok ? "novo_contrato" : "nenhum" };
}

export { mesclarContratoPrevia };
