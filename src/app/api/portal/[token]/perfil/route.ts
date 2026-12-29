import { and, eq, sql } from "drizzle-orm";
import { after, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { interacoes, leads } from "../../../../../../db/schema";
import { db } from "@/lib/db";
import { lerCelular, lerEmail } from "@/lib/documentos/contato";
import { registrarContatoConjuge } from "@/lib/documentos/contato-conjuge";
import { opcaoValida, rotuloResposta, type CampoPerfil } from "@/lib/portal/checklist";
import { normEstadoCivil } from "@/lib/documentos/lista";
import { lerEConferir } from "@/lib/portal/leitura";
import { resolvePortalToken } from "@/lib/portal/token";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// A conferência da lista roda depois da resposta (after).
export const maxDuration = 300;

type Ctx = { params: Promise<{ token: string }> };

const corpo = z.union([
  z.object({
    campo: z.enum(["estadoCivil", "ocupacao", "conjugeCompoeRenda", "conjugeOcupacao", "imovelTitular"]),
    valor: z.string().max(60),
  }),
  z.object({ naoDeclaraIr: z.enum(["irpf", "conjuge_irpf"]), valor: z.boolean() }),
  z.object({ contatoConjuge: z.object({ telefone: z.string().max(40), email: z.string().max(160) }) }),
]);

const NOME: Record<CampoPerfil, string> = {
  estadoCivil: "estado civil",
  ocupacao: "ocupação",
  conjugeCompoeRenda: "renda do cônjuge entra na solicitação",
  conjugeOcupacao: "ocupação do cônjuge",
  imovelTitular: "imóvel no nome de quem",
};

/** Respostas do cliente que acertam a lista de documentos dele. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const { token } = await params;
  if (!rateLimit(`portal-perfil:${clientIp(request.headers)}`, 40, 60_000)) {
    return NextResponse.json({ error: "Muitas respostas seguidas. Espere um minuto." }, { status: 429 });
  }
  const leadId = await resolvePortalToken(token);
  if (!leadId) return NextResponse.json({ error: "link inválido ou expirado" }, { status: 401 });
  const dados = corpo.safeParse(await request.json().catch(() => null));
  if (!dados.success) return NextResponse.json({ error: "resposta inválida" }, { status: 400 });
  const d = dados.data;

  const evento = (conteudo: string, metadata: Record<string, unknown>) =>
    db.insert(interacoes).values({
      leadId,
      autorId: null,
      tipo: "evento_sistema",
      conteudo,
      metadata: { canal: "portal", ...metadata } as never,
    });

  // Não muda o que falta de documento: não há o que conferir de novo.
  if ("contatoConjuge" in d) {
    const { telefone, email } = d.contatoConjuge;
    const novo = { telefone: lerCelular(telefone), email: lerEmail(email) };
    // Vazio = não mexeu naquele campo; escrito e não entendido = a página pede de novo.
    if ((telefone.trim() && !novo.telefone) || (email.trim() && !novo.email) || (!novo.telefone && !novo.email)) {
      return NextResponse.json({ error: "resposta inválida" }, { status: 400 });
    }
    await registrarContatoConjuge(leadId, novo, "portal");
    return NextResponse.json({ ok: true });
  }

  // A lista mudou: talvez já esteja completa.
  after(() => lerEConferir(leadId).catch((e) => console.error("[portal] conferência falhou:", e)));

  if ("naoDeclaraIr" in d) {
    const pessoa = d.naoDeclaraIr === "conjuge_irpf" ? "conjuge" : "titular";
    const quem = pessoa === "conjuge" ? "o cônjuge não declara" : "não declara";
    const doEvento = and(
      eq(interacoes.leadId, leadId),
      eq(interacoes.tipo, "evento_sistema"),
      sql`${interacoes.metadata} ->> 'kind' = 'irpf_nao_declara'`,
      sql`coalesce(${interacoes.metadata} ->> 'pessoa', 'titular') = ${pessoa}`,
    );
    if (d.valor) {
      const [ja] = await db.select({ id: interacoes.id }).from(interacoes).where(doEvento).limit(1);
      if (!ja) await evento(`O cliente informou na página de documentos que ${quem} Imposto de Renda.`, { kind: "irpf_nao_declara", pessoa });
    } else {
      await db.delete(interacoes).where(doEvento);
    }
    return NextResponse.json({ ok: true });
  }

  if (!opcaoValida(d.campo, d.valor)) return NextResponse.json({ error: "resposta inválida" }, { status: 400 });
  const set: Partial<typeof leads.$inferInsert> =
    d.campo === "conjugeCompoeRenda"
      ? { conjugeCompoeRenda: d.valor === "sim" }
      : { [d.campo]: d.valor };
  const [antes] = await db
    .select({
      estadoCivil: leads.estadoCivil,
      ocupacao: leads.ocupacao,
      conjugeCompoeRenda: leads.conjugeCompoeRenda,
      conjugeOcupacao: leads.conjugeOcupacao,
      imovelTitular: leads.imovelTitular,
    })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!antes) return NextResponse.json({ error: "link inválido ou expirado" }, { status: 401 });
  // Deixou de ter cônjuge: a lista não pode seguir pedindo a renda dele.
  const comConjuge = (v: string | null) => ["casado", "uniao"].includes(normEstadoCivil(v));
  if (d.campo === "estadoCivil" && antes.conjugeCompoeRenda && comConjuge(antes.estadoCivil) && !comConjuge(d.valor)) {
    set.conjugeCompoeRenda = null;
  }
  await db.update(leads).set({ ...set, updatedAt: new Date() }).where(eq(leads.id, leadId));
  const anterior = antes[d.campo];
  const era =
    anterior == null ? "" : ` (antes: ${rotuloResposta(d.campo, anterior === true ? "sim" : anterior === false ? "nao" : anterior)})`;
  await evento(
    `O cliente respondeu na página de documentos — ${NOME[d.campo]}: ${rotuloResposta(d.campo, d.valor)}${era}.`,
    { kind: "portal_resposta", campo: d.campo, valor: d.valor },
  );
  return NextResponse.json({ ok: true });
}
