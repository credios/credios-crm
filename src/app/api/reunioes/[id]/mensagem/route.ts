import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { interacoes, reunioes } from "../../../../../../db/schema";
import { gerarAgendaToken } from "@/lib/agenda/token";
import { getAppUser } from "@/lib/auth/get-app-user";
import { db } from "@/lib/db";
import { situacaoDocumentos } from "@/lib/documentos/leitura";
import { generatePortalToken, portalUrl } from "@/lib/portal/token";
import { ehCgi } from "@/lib/produtos";
import { carregarReuniao } from "@/lib/reunioes/acesso";
import { quandoFalado, RESULTADOS } from "@/lib/reunioes/desfecho";
import { lerResumoDaReuniao } from "@/lib/reunioes/mensagem";
import { mensagemDaReuniao, mensagemSemReuniao } from "@/lib/reunioes/mensagem-texto";

type Ctx = { params: Promise<{ id: string }> };

export const maxDuration = 60;

const ENCERRADO = ["fechado", "perdido", "desqualificado"];

/**
 * Prepara a mensagem ao cliente a partir do que foi registrado. Não envia nada:
 * o consultor confere, ajusta e manda pelo WhatsApp dele.
 */
export async function POST(_request: NextRequest, { params }: Ctx) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  const r = await carregarReuniao(id, user);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const { reuniao, lead } = r;

  const [registro] = await db
    .select({ conteudo: interacoes.conteudo, metadata: interacoes.metadata })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, lead.id),
        inArray(interacoes.tipo, ["reuniao", "evento_sistema"]),
        sql`${interacoes.metadata} ->> 'reuniaoId' = ${id}`,
        sql`${interacoes.metadata} ->> 'desfecho' is not null`,
      ),
    )
    .orderBy(desc(interacoes.criadoEm))
    .limit(1);
  const meta = (registro?.metadata ?? {}) as { desfecho?: string; novaReuniaoId?: string };
  const resultado = RESULTADOS.find((x) => x === meta.desfecho);
  if (!registro || !resultado) {
    return NextResponse.json({ error: "Registre a reunião primeiro." }, { status: 409 });
  }

  const primeiroNome = lead.nome.trim().split(/\s+/)[0] ?? lead.nome;
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const andamento = !ENCERRADO.includes(lead.status);

  if (resultado !== "realizada") {
    const [nova] = meta.novaReuniaoId
      ? await db
          .select({ inicio: reunioes.inicio, meetLink: reunioes.meetLink })
          .from(reunioes)
          .where(eq(reunioes.id, meta.novaReuniaoId))
          .limit(1)
      : [];
    const oferece = resultado !== "remarcada" && !nova && ehCgi(lead) && andamento && base;
    return NextResponse.json({
      texto: mensagemSemReuniao(resultado, {
        primeiroNome,
        quando: quandoFalado(reuniao.inicio),
        linkAgenda: oferece ? `${base}/agendar/${gerarAgendaToken(lead.id)}` : null,
        novaData: nova ? quandoFalado(nova.inicio) : null,
        meetLink: nova?.meetLink ?? null,
      }),
      retorno: null,
      segue: true,
      completa: true,
    });
  }

  // A primeira linha é a do sistema ("✅ Reunião realizada."); o resto é o resumo.
  const resumo = (registro.conteudo ?? "").split("\n").slice(1).join("\n").trim();
  const leitura = await lerResumoDaReuniao(resumo);
  const lido = leitura ?? { segue: true, passos: [], retorno: null };

  let linkDocs: string | null = null;
  if (lido.segue && ehCgi(lead) && andamento) {
    const pedeDocs =
      lido.passos.some((p) => p.documentos) ||
      (lead.status === "aguardando_documentacao" &&
        !(await situacaoDocumentos(lead.id).then((s) => s.completo).catch(() => false)));
    if (pedeDocs) {
      const url = portalUrl((await generatePortalToken(lead.id, user.id)).token);
      if (url.startsWith("http")) linkDocs = url;
    }
  }

  return NextResponse.json({
    texto: mensagemDaReuniao(primeiroNome, lido, linkDocs),
    retorno: lido.retorno,
    segue: lido.segue,
    // false = a IA não leu o resumo: a tela pede para completar os combinados.
    completa: !!leitura && leitura.passos.length > 0,
  });
}
