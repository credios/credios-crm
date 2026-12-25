import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { leads, reunioes, users } from "../../../../db/schema";
import { db } from "@/lib/db";
import { quemFala } from "@/lib/leads/numero-consultor";
import { mensagemAoConsultor } from "@/lib/sdr/lembrete-texto";

type Ctx = { params: Promise<{ id: string }> };

/** Número da Heloísa: atende se o consultor não tem número de trabalho cadastrado. */
const NUMERO_CREDIOS = "554720171026";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Atalho público do lembrete de reunião: leva o cliente à conversa de WhatsApp
 * com o consultor (o Meta não aceita wa.me em botão de modelo). O endereço é o
 * id da reunião, que só o cliente recebe. Não grava nada: robôs de prévia de
 * link também abrem este endereço.
 */
export async function GET(_request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const destino = (numero: string, texto?: string) =>
    NextResponse.redirect(
      `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`,
      { status: 302, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
    );
  if (!UUID.test(id)) return destino(NUMERO_CREDIOS);

  try {
    const [r] = await db
      .select({
        inicio: reunioes.inicio,
        leadNome: leads.nome,
        consultorNome: users.nome,
        consultorEmail: users.email,
        consultorAtivo: users.ativo,
      })
      .from(reunioes)
      .innerJoin(leads, eq(leads.id, reunioes.leadId))
      .leftJoin(users, eq(users.id, reunioes.consultorId))
      .where(eq(reunioes.id, id))
      .limit(1);
    if (!r) return destino(NUMERO_CREDIOS);
    const quem =
      r.consultorNome && r.consultorEmail && r.consultorAtivo
        ? quemFala({ nome: r.consultorNome, email: r.consultorEmail })
        : null;
    return destino(
      quem?.numero ?? NUMERO_CREDIOS,
      mensagemAoConsultor({
        leadNome: r.leadNome,
        quem: quem?.numero ? quem : null,
        inicio: r.inicio,
        agora: new Date(),
      }),
    );
  } catch (e) {
    // O cliente clicou para falar com alguém: sem banco, a Heloísa atende.
    console.error("[falar] falhou:", e);
    return destino(NUMERO_CREDIOS);
  }
}
