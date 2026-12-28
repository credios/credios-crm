import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { eq } from "drizzle-orm";

import { parceiroInteracoes, parceiros, users } from "../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { podeAtribuirParceiros, podeCadastrarParceiro } from "@/lib/parceiros/acesso";
import {
  buscarCadastros,
  principalEntre,
  travarCadastro,
  whatsappDoCadastro,
} from "@/lib/parceiros/cadastro";
import { registrarPeriodoNaCarteira } from "@/lib/parceiros/carteira";
import { db } from "@/lib/db";
import { limparDocumento } from "@/lib/formatters/cpf-cnpj";
import {
  PARCEIRO_ORIGENS,
  PARCEIRO_SEGMENTOS,
} from "@/lib/parceiros/constants";
import { PRODUTOS_ATIVOS } from "@/lib/produtos";

// POST /api/parceiros — criação manual (indicação, prospecção ativa, evento).
// Quem tem o módulo de parceiros cadastra e vira o responsável (plano de
// 04/12/2026); admin e gerente escolhem o responsável ou deixam na triagem.
// Antes de salvar, procura o mesmo parceiro por CPF/CNPJ, e-mail e WhatsApp:
// vale quem cadastrou primeiro. A trava e a busca são as mesmas do cadastro
// público, da Heloísa e do site (src/lib/parceiros/cadastro.ts).

const createSchema = z.object({
  nome: z.string().min(2).max(160),
  empresa: z.string().max(160).optional().nullable(),
  email: z.string().email().max(160).optional().nullable(),
  whatsapp: z.string().min(8).max(32).optional().nullable(),
  segmento: z.enum(PARCEIRO_SEGMENTOS).optional().nullable(),
  cidade: z.string().max(120).optional().nullable(),
  estado: z.string().length(2).optional().nullable(),
  cpfCnpj: z.string().max(20).optional().nullable(),
  origem: z.enum(PARCEIRO_ORIGENS).default("prospeccao"),
  notas: z.string().max(4000).optional().nullable(),
  /** admin/gerente: null = pool de triagem; consultor: ignorado (vira ele). */
  consultorId: z.string().uuid().optional().nullable(),
  produtosHabilitados: z.array(z.enum(PRODUTOS_ATIVOS)).min(1).optional(),
});

export async function POST(request: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!podeCadastrarParceiro(user)) {
    return NextResponse.json(
      { error: "Seu usuário não tem o módulo de parceiros. Peça ao administrador para ligar." },
      { status: 403 },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "json inválido" }, { status: 400 });
  }
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "dados inválidos" },
      { status: 400 },
    );
  }
  const data = parsed.data;

  // Quem não faz triagem cadastra para a própria carteira.
  const consultorId = podeAtribuirParceiros(user) ? (data.consultorId ?? null) : user.id;
  // Produtos marcados no cadastro são a intenção; só valem para indicar
  // depois do contrato assinado (que confirma ou muda a escolha).
  const produtosHabilitados = data.produtosHabilitados;

  const doc = limparDocumento(data.cpfCnpj) || null;
  const email = data.email?.trim().toLowerCase() || null;
  const whatsapp = whatsappDoCadastro(data.whatsapp);
  const chaves = { documento: doc, email, whatsapp };

  const r = await db.transaction(async (tx) => {
    await travarCadastro(tx, chaves);
    const existente = principalEntre(await buscarCadastros(tx, chaves), doc);
    if (existente) {
      const [responsavel] = existente.consultorId
        ? await tx.select({ nome: users.nome }).from(users).where(eq(users.id, existente.consultorId)).limit(1)
        : [];
      return { existente: { id: existente.id, nome: existente.nome, responsavel: responsavel?.nome } };
    }

    const [criado] = await tx
      .insert(parceiros)
      .values({
        nome: data.nome.trim(),
        empresa: data.empresa?.trim() ?? null,
        email,
        whatsapp,
        segmento: data.segmento ?? null,
        cidade: data.cidade?.trim() ?? null,
        estado: data.estado?.toUpperCase() ?? null,
        cpfCnpj: doc,
        origem: data.origem,
        notas: data.notas?.trim() ?? null,
        ...(produtosHabilitados ? { produtosHabilitados } : {}),
        consultorId,
        atribuidoEm: consultorId ? new Date() : null,
        atribuidoPor: consultorId ? user.id : null,
        // Quem cadastra para a própria carteira já está em contato.
        ...(consultorId && consultorId === user.id && !podeAtribuirParceiros(user)
          ? { status: "em_contato" }
          : {}),
        createdBy: user.id,
      })
      .returning({ id: parceiros.id });

    const id = criado!.id;
    if (consultorId) {
      await registrarPeriodoNaCarteira(tx, {
        parceiroId: id,
        userId: consultorId,
        motivo: consultorId === user.id ? "Cadastrou o parceiro" : "Atribuído no cadastro",
        feitoPor: user.id,
      });
    }
    await tx.insert(parceiroInteracoes).values({
      parceiroId: id,
      autorId: user.id,
      tipo: "evento_sistema",
      conteudo: `Parceiro cadastrado manualmente por ${user.nome}.`,
      metadata: { kind: "criacao_manual" },
    });
    return { id };
  });

  if ("existente" in r && r.existente) {
    const { existente } = r;
    return NextResponse.json(
      {
        error: existente.responsavel
          ? `Este parceiro já está cadastrado (${existente.nome}), na carteira de ${existente.responsavel}.`
          : `Este parceiro já está cadastrado (${existente.nome}), ainda sem responsável.`,
        existenteId: existente.id,
      },
      { status: 409 },
    );
  }
  const { id } = r;

  const meta = extractRequestMeta(request);
  void logAction(null, user.id, "parceiro_criado", "parceiro", id, {}, meta);

  return NextResponse.json({ data: { id } }, { status: 201 });
}
