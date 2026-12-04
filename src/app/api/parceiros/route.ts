import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { eq, or, sql } from "drizzle-orm";

import { parceiroInteracoes, parceiros, users } from "../../../../db/schema";
import { extractRequestMeta, logAction } from "@/lib/audit";
import { getAppUser } from "@/lib/auth/get-app-user";
import { podeAtribuirParceiros, podeCadastrarParceiro } from "@/lib/parceiros/acesso";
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
// vale quem cadastrou primeiro. Candidatos do site entram pelo webhook.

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

/** Parceiro já cadastrado com o mesmo documento, e-mail ou WhatsApp. */
async function buscarExistente(doc: string | null, email: string | null, whatsapp: string | null) {
  const conds = [];
  if (doc) conds.push(eq(parceiros.cpfCnpj, doc));
  if (email) conds.push(sql`lower(${parceiros.email}) = ${email}`);
  if (whatsapp) conds.push(eq(parceiros.whatsapp, whatsapp));
  if (conds.length === 0) return null;
  const [p] = await db
    .select({ id: parceiros.id, nome: parceiros.nome, responsavel: users.nome })
    .from(parceiros)
    .leftJoin(users, eq(users.id, parceiros.consultorId))
    .where(or(...conds))
    .limit(1);
  return p ?? null;
}

function normalizaWhatsapp(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = v.replace(/\D/g, "");
  if (d.length < 10) return null;
  return d.startsWith("55") ? `+${d}` : `+55${d}`;
}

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
  const whatsapp = normalizaWhatsapp(data.whatsapp);
  const existente = await buscarExistente(doc, email, whatsapp);
  if (existente) {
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

  const [criado] = await db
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
    await registrarPeriodoNaCarteira(db, {
      parceiroId: id,
      userId: consultorId,
      motivo: consultorId === user.id ? "Cadastrou o parceiro" : "Atribuído no cadastro",
      feitoPor: user.id,
    });
  }
  await db.insert(parceiroInteracoes).values({
    parceiroId: id,
    autorId: user.id,
    tipo: "evento_sistema",
    conteudo: `Parceiro cadastrado manualmente por ${user.nome}.`,
    metadata: { kind: "criacao_manual" },
  });

  const meta = extractRequestMeta(request);
  void logAction(null, user.id, "parceiro_criado", "parceiro", id, {}, meta);

  return NextResponse.json({ data: { id } }, { status: 201 });
}
