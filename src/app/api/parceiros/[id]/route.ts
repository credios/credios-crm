import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { parceiroInteracoes, parceiros } from "../../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";
import {
  podeAtribuirParceiros,
  podeDefinirComercial,
  podeGerirParceiro,
} from "@/lib/parceiros/acesso";
import { transferirParceiros } from "@/lib/parceiros/carteira";
import { definirAcessoPortal } from "@/lib/portal-parceiro/conta";
import { db } from "@/lib/db";
import { isValidCpf, limparDocumento } from "@/lib/formatters/cpf-cnpj";
import { sincronizarEmailDeLogin } from "@/lib/portal-parceiro/conta";
import {
  ATIVIDADE_INTERMEDIACAO,
  PARCEIRO_MOTIVOS_ENCERRAMENTO,
  PARCEIRO_MOTIVOS_PERDA,
  PARCEIRO_SEGMENTOS,
  PARCEIRO_STATUS,
  PARCEIRO_STATUS_LABEL,
  type ParceiroStatus,
} from "@/lib/parceiros/constants";
import { PRODUTO_LABEL_CURTO, PRODUTOS_ATIVOS } from "@/lib/produtos";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/parceiros/[id] — edição de dados, transição de status e
// atribuição (triagem/transferência). Regras (src/lib/parceiros/acesso.ts):
//   - sem o módulo de parceiros: bloqueado
//   - com o módulo: só os parceiros da própria carteira; não reatribui
//   - atribuição (consultorId): admin/gerente — vira transferência, com
//     histórico e os leads no começo indo junto (src/lib/parceiros/carteira.ts)
//   - perdido e encerrado exigem motivo; encerrar suspende o portal
//   - gestão comercial (produtos, PIX, comissões): só admin

const patchSchema = z.object({
  nome: z.string().min(2).max(160).optional(),
  empresa: z.string().max(160).optional().nullable(),
  email: z.string().email().max(160).optional().nullable(),
  whatsapp: z.string().max(32).optional().nullable(),
  segmento: z.enum(PARCEIRO_SEGMENTOS).optional().nullable(),
  cidade: z.string().max(120).optional().nullable(),
  estado: z.string().length(2).optional().nullable(),
  cpfCnpj: z.string().max(20).optional().nullable(),
  atividadeIntermediacao: z.enum(ATIVIDADE_INTERMEDIACAO).optional().nullable(),
  representanteNome: z.string().max(160).optional().nullable(),
  representanteCpf: z.string().max(20).optional().nullable(),
  notas: z.string().max(4000).optional().nullable(),
  status: z.enum(PARCEIRO_STATUS).optional(),
  motivoPerda: z.enum(PARCEIRO_MOTIVOS_PERDA).optional().nullable(),
  motivoPerdaDetalhe: z.string().max(400).optional().nullable(),
  motivoEncerramento: z.enum(PARCEIRO_MOTIVOS_ENCERRAMENTO).optional().nullable(),
  consultorId: z.string().uuid().optional().nullable(),
  /** Transferência: leads que vão junto (ausente = seleção padrão). */
  leadIds: z.array(z.string().uuid()).max(500).optional(),
  motivoTransferencia: z.string().max(300).optional().nullable(),
  produtosHabilitados: z.array(z.enum(PRODUTOS_ATIVOS)).min(1).optional(),
  pixChave: z.string().max(160).optional().nullable(),
  // null = sem percentual combinado, vale a tabela da Credios.
  comissaoPadraoBps: z.number().int().min(0).max(10_000).optional().nullable(),
  comissaoCondominioBps: z.number().int().min(0).max(10_000).optional().nullable(),
});

async function loadParceiro(id: string) {
  const [p] = await db
    .select()
    .from(parceiros)
    .where(eq(parceiros.id, id))
    .limit(1);
  return p ?? null;
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await params;
  const parceiro = await loadParceiro(id);
  if (!parceiro || !podeGerirParceiro(user, parceiro)) {
    return NextResponse.json({ error: "não encontrado" }, { status: 404 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "json inválido" }, { status: 400 });
  }
  const parsed = patchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "dados inválidos" },
      { status: 400 },
    );
  }
  const data = parsed.data;
  const set: Record<string, unknown> = {};
  const eventos: Array<typeof parceiroInteracoes.$inferInsert> = [];

  // ── Campos simples ──
  if (data.nome !== undefined) set.nome = data.nome.trim();
  if (data.empresa !== undefined) set.empresa = data.empresa?.trim() ?? null;
  // Identidade do parceiro (e-mail = login do portal; CPF/CNPJ e representante
  // = partes do contrato). Depois que o acesso ao portal existe, só admin
  // altera: senão quem edita o e-mail receberia o próximo link de criar senha.
  const novoEmail = data.email !== undefined ? (data.email?.trim().toLowerCase() ?? null) : undefined;
  const novoDoc = data.cpfCnpj !== undefined ? limparDocumento(data.cpfCnpj) || null : undefined;
  const novoRepNome =
    data.representanteNome !== undefined ? data.representanteNome?.trim() || null : undefined;
  const novoRepCpf =
    data.representanteCpf !== undefined
      ? data.representanteCpf?.replace(/\D/g, "") || null
      : undefined;
  const mudouIdentidade =
    (novoEmail !== undefined && novoEmail !== (parceiro.email ?? null)) ||
    (novoDoc !== undefined && novoDoc !== (parceiro.cpfCnpj ?? null)) ||
    (novoRepNome !== undefined && novoRepNome !== (parceiro.representanteNome ?? null)) ||
    (novoRepCpf !== undefined && novoRepCpf !== (parceiro.representanteCpf ?? null));
  if (mudouIdentidade && parceiro.portalAcesso !== "sem_acesso" && !isAdmin(user)) {
    return NextResponse.json(
      {
        error:
          "Este parceiro já tem acesso ao portal: e-mail, CPF/CNPJ e representante só podem ser alterados pelo admin.",
      },
      { status: 403 },
    );
  }
  if (novoRepCpf && !isValidCpf(novoRepCpf)) {
    return NextResponse.json({ error: "CPF do representante inválido." }, { status: 400 });
  }
  if (novoEmail !== undefined && novoEmail !== (parceiro.email ?? null)) {
    // Admin trocou o e-mail de um parceiro que já tem login: o login acompanha
    // e as sessões abertas caem.
    const r = await sincronizarEmailDeLogin(id, novoEmail);
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 400 });
  }
  if (novoEmail !== undefined) set.email = novoEmail;
  if (novoRepNome !== undefined) set.representanteNome = novoRepNome;
  if (novoRepCpf !== undefined) set.representanteCpf = novoRepCpf;
  if (data.whatsapp !== undefined) {
    const d = (data.whatsapp ?? "").replace(/\D/g, "");
    set.whatsapp = d.length >= 10 ? (d.startsWith("55") ? `+${d}` : `+55${d}`) : null;
  }
  if (data.segmento !== undefined) set.segmento = data.segmento;
  if (data.cidade !== undefined) set.cidade = data.cidade?.trim() ?? null;
  if (data.estado !== undefined) set.estado = data.estado?.toUpperCase() ?? null;
  if (novoDoc !== undefined) set.cpfCnpj = novoDoc;
  if (data.atividadeIntermediacao !== undefined) {
    // É um dado do CNPJ: quem está em CPF não tem.
    const doc = limparDocumento(novoDoc !== undefined ? novoDoc : parceiro.cpfCnpj);
    set.atividadeIntermediacao = doc.length === 14 ? data.atividadeIntermediacao : null;
  }
  if (data.notas !== undefined) set.notas = data.notas?.trim() ?? null;

  // ── Gestão comercial (admin) ──
  if (
    data.produtosHabilitados !== undefined ||
    data.pixChave !== undefined ||
    data.comissaoPadraoBps !== undefined ||
    data.comissaoCondominioBps !== undefined
  ) {
    if (!podeDefinirComercial(user)) {
      return NextResponse.json(
        { error: "apenas admin altera a gestão comercial do parceiro" },
        { status: 403 },
      );
    }
    if (data.produtosHabilitados !== undefined) {
      set.produtosHabilitados = data.produtosHabilitados;
      eventos.push({
        parceiroId: id,
        autorId: user.id,
        tipo: "evento_sistema",
        conteudo: `Produtos habilitados: ${data.produtosHabilitados
          .map((p) => PRODUTO_LABEL_CURTO[p])
          .join(", ")}.`,
        metadata: {
          kind: "produtos_habilitados",
          de: parceiro.produtosHabilitados,
          para: data.produtosHabilitados,
        },
      });
    }
    if (data.pixChave !== undefined) set.pixChave = data.pixChave?.trim() || null;
    if (data.comissaoPadraoBps !== undefined)
      set.comissaoPadraoBps = data.comissaoPadraoBps;
    if (data.comissaoCondominioBps !== undefined)
      set.comissaoCondominioBps = data.comissaoCondominioBps;
  }

  // ── Transição de status ──
  if (data.status && data.status !== parceiro.status) {
    if (data.status === "perdido" && !data.motivoPerda) {
      return NextResponse.json(
        { error: "informe o motivo da perda" },
        { status: 400 },
      );
    }
    if (data.status === "encerrado" && !data.motivoEncerramento) {
      return NextResponse.json({ error: "Informe o motivo do encerramento." }, { status: 400 });
    }
    if (data.status === "encerrado" && !isAdmin(user)) {
      return NextResponse.json(
        { error: "Só o administrador encerra uma parceria." },
        { status: 403 },
      );
    }
    set.status = data.status;
    if (data.status === "encerrado") {
      const detalhe = data.motivoPerdaDetalhe?.trim();
      set.encerradoEm = new Date();
      set.motivoEncerramento = detalhe
        ? `${data.motivoEncerramento}: ${detalhe}`
        : data.motivoEncerramento;
    }
    // Reabrir uma parceria encerrada limpa o registro do encerramento.
    if (parceiro.status === "encerrado" && data.status !== "encerrado") {
      set.encerradoEm = null;
      set.motivoEncerramento = null;
    }
    if (data.status === "perdido") {
      const detalhe = data.motivoPerdaDetalhe?.trim();
      set.motivoPerda = detalhe
        ? `${data.motivoPerda}: ${detalhe}`
        : data.motivoPerda;
    }
    if (data.status === "ativo") set.ativoEm = new Date();
    eventos.push({
      parceiroId: id,
      autorId: user.id,
      tipo: "mudanca_status",
      conteudo: `Status: ${PARCEIRO_STATUS_LABEL[parceiro.status as ParceiroStatus] ?? parceiro.status} → ${PARCEIRO_STATUS_LABEL[data.status]}.`,
      metadata: {
        de: parceiro.status,
        para: data.status,
        ...(data.status === "perdido" ? { motivo: set.motivoPerda } : {}),
        ...(data.status === "encerrado" ? { motivo: set.motivoEncerramento } : {}),
      },
    });
  }

  // ── Atribuição (triagem / transferência) ──
  const transferir =
    data.consultorId !== undefined && data.consultorId !== parceiro.consultorId;
  if (transferir && !podeAtribuirParceiros(user)) {
    return NextResponse.json(
      { error: "Só administradores e gerentes transferem parceiros." },
      { status: 403 },
    );
  }

  const meta = extractRequestMeta(request);
  if (transferir) {
    const r = await transferirParceiros({
      parceiroIds: [id],
      novoResponsavelId: data.consultorId ?? null,
      autor: { id: user.id, nome: user.nome },
      motivo: data.motivoTransferencia ?? null,
      leadIds: data.leadIds,
      meta,
    });
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: r.status });
  }

  if (Object.keys(set).length === 0) {
    return NextResponse.json({ ok: true, semMudanca: !transferir });
  }
  set.updatedAt = new Date();
  await db.update(parceiros).set(set).where(eq(parceiros.id, id));
  if (eventos.length > 0) await db.insert(parceiroInteracoes).values(eventos);

  // Parceria encerrada: o portal fica suspenso (as comissões devidas seguem).
  if (set.status === "encerrado" && parceiro.portalAcesso !== "sem_acesso") {
    await definirAcessoPortal(id, "suspender", user.id).catch((e) =>
      console.error("[parceiros] suspender portal no encerramento falhou:", e),
    );
  }

  void logAction(null, user.id, "parceiro_editado", "parceiro", id, {
    campos: Object.keys(set),
  }, meta);

  return NextResponse.json({ ok: true });
}
