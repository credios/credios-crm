import "server-only";

import crypto from "node:crypto";

import { and, count, eq, gte, sql } from "drizzle-orm";
import { after } from "next/server";

import { interacoes, leadDocumentos, leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { CAMPOS_PERFIL_DOCS } from "@/lib/documentos/leitura";
import { CHAVE_OUTROS, CHAVES_CONHECIDAS } from "@/lib/documentos/lista";
import { sendDocsIniciadosEmail } from "@/lib/notifications/email";
import { TEXTO_AUTORIZACAO } from "@/lib/piloto/andamento";
import { pilotoDaPagina } from "@/lib/piloto/pagina";
import { ARQUIVO_GRANDE, extensaoDoMime, FORMATO_NAO_ACEITO, mimeAceito, TAMANHO_MAXIMO } from "@/lib/portal/arquivos";
import { dadosDoItem } from "@/lib/portal/checklist";
import { lerDepoisDoEnvio } from "@/lib/portal/leitura";
import { registrarEventoUnico } from "@/lib/whatsapp/alertas";

/** Teto por lead: nenhum caso real chega perto. */
const MAX_ARQUIVOS_POR_LEAD = 200;

export type Recusa = { erro: string; status: number };
export type Destino = { caminho: string; mime: string };

/** Confere o arquivo antes do envio e devolve onde ele será guardado. */
export async function prepararEnvio(
  leadId: string,
  a: { tipo: string; nome: string; tamanho: number; mime: string },
): Promise<Destino | Recusa> {
  if (!CHAVES_CONHECIDAS.has(a.tipo)) return { erro: "Documento desconhecido.", status: 400 };
  if (!Number.isFinite(a.tamanho) || a.tamanho <= 0) return { erro: "O arquivo está vazio.", status: 400 };
  if (a.tamanho > TAMANHO_MAXIMO) return { erro: ARQUIVO_GRANDE, status: 413 };
  const mime = mimeAceito(a.nome, a.mime);
  if (!mime) return { erro: FORMATO_NAO_ACEITO, status: 415 };

  const perfil = await perfilDocs(leadId);
  if (!perfil) return { erro: "Link inválido.", status: 401 };
  const [n] = await db
    .select({
      total: count(),
      doTipo: sql<number>`count(*) filter (where ${leadDocumentos.tipo} = ${a.tipo})::int`,
    })
    .from(leadDocumentos)
    .where(eq(leadDocumentos.leadId, leadId));
  const { max } = dadosDoItem(perfil, a.tipo);
  if ((n?.doTipo ?? 0) >= max || (n?.total ?? 0) >= MAX_ARQUIVOS_POR_LEAD) {
    return { erro: itemCheio(max), status: 422 };
  }
  return { caminho: `${leadId}/${a.tipo}/${crypto.randomUUID()}.${extensaoDoMime(mime)}`, mime };
}

const itemCheio = (max: number) => `Este item já tem o máximo de ${max} arquivos.`;

/** O item encheu entre o começo e o fim deste envio. */
export class ItemCheio extends Error {}

/** Uma escolha de arquivo não pode ser do futuro (com folga) nem de outro dia. */
const ESCOLHA_MAX_MS = 24 * 3_600_000;
const ESCOLHA_FOLGA_MS = 5_000;

/**
 * Hora que ordena os arquivos no PDF, no ZIP e na leitura: a da ESCOLHA no
 * aparelho (as páginas sobem ao mesmo tempo e chegam fora de ordem). Hora
 * ausente ou absurda = agora.
 */
export function horaDaEscolha(escolhidoEm: number | null | undefined, agora = Date.now()): Date {
  const valida =
    typeof escolhidoEm === "number" &&
    Number.isFinite(escolhidoEm) &&
    escolhidoEm <= agora + ESCOLHA_FOLGA_MS &&
    escolhidoEm > agora - ESCOLHA_MAX_MS;
  return new Date(valida ? escolhidoEm : agora);
}

export async function perfilDocs(leadId: string) {
  const [perfil] = await db.select(CAMPOS_PERFIL_DOCS).from(leads).where(eq(leads.id, leadId)).limit(1);
  return perfil ?? null;
}

export type DocRegistrado = { id: string; tipo: string; nome: string; tamanho: number };

/**
 * Arquivo guardado → linha em `lead_documentos`, timeline, aviso ao consultor
 * no início do envio e leitura. Repetir com o mesmo caminho devolve o registro
 * que já existe (o navegador tenta de novo quando a rede cai). Os envios
 * simultâneos do mesmo lead passam um por vez: assim o limite do item e o aviso
 * de "começou a enviar" valem de verdade.
 */
export async function registrarDocumento(d: {
  leadId: string;
  tipo: string;
  caminho: string;
  nome: string;
  mime: string;
  tamanho: number;
  /** Quando o cliente escolheu o arquivo (relógio do servidor, em ms). */
  escolhidoEm?: number | null;
}): Promise<DocRegistrado> {
  const nome = d.nome.replace(/\s+/g, " ").trim().slice(0, 300) || "documento";
  const perfil = await perfilDocs(d.leadId);
  const { categoria, rotulo, max } = dadosDoItem(perfil ?? { estadoCivil: null, conjugeCompoeRenda: null }, d.tipo);

  const r = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`documentos:${d.leadId}`}))`);
    const doLead = await tx
      .select({ id: leadDocumentos.id, tipo: leadDocumentos.tipo, caminho: leadDocumentos.storagePath })
      .from(leadDocumentos)
      .where(eq(leadDocumentos.leadId, d.leadId));
    const ja = doLead.find((x) => x.caminho === d.caminho);
    if (ja) return { id: ja.id, novo: null };
    if (doLead.length >= MAX_ARQUIVOS_POR_LEAD || doLead.filter((x) => x.tipo === d.tipo).length >= max) {
      throw new ItemCheio(itemCheio(max));
    }
    // Primeiro arquivo em 12 h = começo de um envio: só aí o consultor é avisado.
    const [recente] = await tx
      .select({ id: interacoes.id })
      .from(interacoes)
      .where(
        and(
          eq(interacoes.leadId, d.leadId),
          eq(interacoes.tipo, "documento_recebido"),
          gte(interacoes.criadoEm, sql`now() - interval '12 hours'`),
        ),
      )
      .limit(1);
    const [doc] = await tx
      .insert(leadDocumentos)
      .values({
        leadId: d.leadId,
        tipo: d.tipo,
        categoria,
        rotulo,
        storagePath: d.caminho,
        filenameOriginal: nome,
        mime: d.mime,
        tamanhoBytes: d.tamanho,
        origem: "portal",
        createdAt: horaDaEscolha(d.escolhidoEm),
      })
      .returning({ id: leadDocumentos.id });
    const [evento] = await tx
      .insert(interacoes)
      .values({
        leadId: d.leadId,
        autorId: null,
        tipo: "documento_recebido",
        conteudo: `Documento recebido pela página do cliente: ${rotulo} (${nome})`,
        metadata: { canal: "portal", tipo: d.tipo, categoria, storagePath: d.caminho } as never,
        // Com a trava, a hora de cada envio é diferente e segue a ordem de chegada.
        criadoEm: sql`clock_timestamp()`,
      })
      .returning({ id: interacoes.id });
    return { id: doc!.id, novo: { eventoId: evento!.id, comeco: !recente } };
  });

  const { novo } = r;
  if (novo) {
    after(async () => {
      if (novo.comeco) {
        await registrarAutorizacao(d.leadId).catch((e) => console.error("[portal] autorização não registrada:", e));
        // Sem item escolhido, o nome do arquivo diz mais do que "Outro documento".
        await avisarConsultor(d.leadId, d.tipo === CHAVE_OUTROS ? nome : rotulo).catch((e) => console.error("[portal] aviso ao consultor falhou:", e));
      }
      await lerDepoisDoEnvio(d.leadId, novo.eventoId);
    });
  }
  return { id: r.id, tipo: d.tipo, nome, tamanho: d.tamanho };
}

/**
 * A página do atendimento por IA diz que, ao enviar, o cliente autoriza o
 * compartilhamento com as instituições: guarda quando e com que texto.
 */
async function registrarAutorizacao(leadId: string): Promise<void> {
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId)).limit(1);
  if (!lead || !(await pilotoDaPagina(lead))) return;
  await registrarEventoUnico(
    leadId,
    "autorizacao_documentos",
    `Primeiro envio pela página do cliente, com o aviso: “${TEXTO_AUTORIZACAO}”`,
    { canal: "portal", texto: TEXTO_AUTORIZACAO },
  );
}

async function avisarConsultor(leadId: string, rotulo: string): Promise<void> {
  const [r] = await db
    .select({ lead: leads, nome: users.nome, email: users.email })
    .from(leads)
    .innerJoin(users, eq(users.id, leads.consultorId))
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!r?.email) return;
  await sendDocsIniciadosEmail({ to: r.email, consultorNome: r.nome, lead: r.lead, rotuloDocumento: rotulo });
}
