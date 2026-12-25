import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { interacoes, leadDocumentos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  destinoDocumento,
  PESSOAS_LIDAS,
  statusEssenciais,
  TIPOS_LIDOS,
  type DocRecebido,
  type PessoaLida,
  type StatusItem,
  type TipoLido,
} from "@/lib/documentos/essenciais";
import { blocoMidiaParaIA } from "@/lib/whatsapp/midia";

// Leitura dos arquivos que o cliente manda no WhatsApp: a IA identifica o
// documento, de quem é, se está legível e a data de emissão; o arquivo é
// reclassificado nos documentos do lead (mesmas chaves do portal) e a leitura
// fica na timeline. Só ORGANIZA — não analisa crédito nem aprova nada.

const MODEL = "claude-sonnet-5-5";
/** Arquivos ainda não lidos têm este tipo (gravado por salvarMidiaNoLead). */
const TIPO_NAO_LIDO = "whatsapp";
// Cliente costuma mandar o documento em várias fotos (matrícula, IR, extratos):
// lê até 24 por rodada, 4 de cada vez.
const MAX_POR_RODADA = 24;
const EM_PARALELO = 4;

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!_client) _client = new Anthropic({ maxRetries: 3 });
  return _client;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tipo", "pessoa", "legivel", "data_emissao", "nome_no_documento", "resumo", "fecho_da_certidao", "conjuge_citado"],
  properties: {
    tipo: { type: "string", enum: [...TIPOS_LIDOS] },
    pessoa: { type: "string", enum: [...PESSOAS_LIDAS] },
    legivel: { type: "boolean" },
    data_emissao: { anyOf: [{ type: "string" }, { type: "null" }] },
    nome_no_documento: { anyOf: [{ type: "string" }, { type: "null" }] },
    resumo: { type: "string" },
    fecho_da_certidao: { type: "boolean" },
    conjuge_citado: { type: "string" },
  },
} as const;

type Leitura = {
  tipo: TipoLido;
  pessoa: PessoaLida;
  legivel: boolean;
  data_emissao: string | null;
  nome_no_documento: string | null;
  resumo: string;
  /** Só matrícula: este arquivo traz o fecho/certificação final. */
  fecho_da_certidao: boolean;
  /** Cônjuge/companheiro(a) citado no documento, ou "". */
  conjuge_citado: string;
};

function instrucoes(titular: string, conjuge: string | null): string {
  return `Você organiza documentos de clientes de crédito com garantia de imóvel. Recebe UM arquivo (foto ou PDF) e identifica o que é.

O arquivo pode ser uma FOTO de celular e pode ser só UMA PÁGINA de um documento maior (matrícula, declaração de IR e extratos costumam vir em várias fotos): identifique pelo conteúdo daquela página.

Tipos:
- matricula: certidão de matrícula do imóvel / certidão de ônus reais (cartório de registro de imóveis).
- iptu: carnê ou capa do IPTU / espelho do cadastro imobiliário da prefeitura.
- identidade: RG, CNH, RNE ou documento de identidade.
- irpf_declaracao: declaração de Imposto de Renda Pessoa Física (páginas da declaração).
- irpf_recibo: recibo de entrega da declaração de Imposto de Renda.
- extrato_bancario: extrato de conta bancária.
- comprovante_renda: holerite, contracheque, extrato de benefício do INSS, pró-labore.
- certidao_estado_civil: certidão de casamento, nascimento, escritura de união estável.
- outro: qualquer outra coisa (proposta de banco, foto do imóvel, comprovante de residência, print de conversa…).

Pessoas: o titular é "${titular}"${conjuge ? `; o cônjuge é "${conjuge}"` : ""}. Use "titular" ou "conjuge" quando o nome no documento bater; "outra" se for de outra pessoa; "nao_identificado" se não houver nome (matrícula e IPTU são do imóvel: use "titular").

- legivel: false se estiver borrado, cortado a ponto de não dar pra ler os dados principais, com reflexo cobrindo o texto, ou escuro demais. Foto torta ou com fundo aparecendo, mas lendo bem, é legível.
- data_emissao: data de emissão no formato AAAA-MM-DD quando aparecer; senão null. Na MATRÍCULA, só a data de emissão da certidão, que fica no fecho (junto da certificação, assinatura ou selo) — nunca a data de um registro (R.) ou averbação (Av.).
- fecho_da_certidao: true só se este arquivo traz o fecho da certidão de matrícula (certificação final "o referido é verdade", "certifico…", assinatura/selo e emissão). Página que termina em "segue no verso" ou sem esse fecho = false. Outros documentos: false.
- conjuge_citado: nome do cônjuge ou companheiro(a) do titular quando o documento citar (ex.: declaração de IR, certidão, matrícula); senão "".
- nome_no_documento: o nome principal que aparece, ou null.
- resumo: uma frase curta e objetiva do que é o arquivo (ex.: "Matrícula 12.345 do 1º RI de Blumenau, emitida em 10/11/2026"). Não avalie crédito nem comente ônus, dívidas ou valores.`;
}

function normalizar(texto: string): Leitura | null {
  try {
    const i = texto.indexOf("{");
    const j = texto.lastIndexOf("}");
    const o = JSON.parse(texto.slice(i, j + 1)) as Record<string, unknown>;
    const tipo = (TIPOS_LIDOS as readonly string[]).includes(o.tipo as string) ? (o.tipo as TipoLido) : "outro";
    const pessoa = (PESSOAS_LIDAS as readonly string[]).includes(o.pessoa as string)
      ? (o.pessoa as PessoaLida)
      : "nao_identificado";
    const emissao =
      typeof o.data_emissao === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.data_emissao) ? o.data_emissao : null;
    return {
      tipo,
      pessoa,
      legivel: o.legivel !== false,
      data_emissao: emissao,
      nome_no_documento: typeof o.nome_no_documento === "string" ? o.nome_no_documento.slice(0, 120) : null,
      resumo: typeof o.resumo === "string" ? o.resumo.slice(0, 240) : "",
      fecho_da_certidao: o.fecho_da_certidao === true,
      conjuge_citado: typeof o.conjuge_citado === "string" ? o.conjuge_citado.trim().slice(0, 120) : "",
    };
  } catch {
    return null;
  }
}

async function lerArquivo(
  storagePath: string,
  mime: string,
  titular: string,
  conjuge: string | null,
): Promise<Leitura | null> {
  const bloco = await blocoMidiaParaIA(storagePath, mime);
  if (!bloco) return null;
  const resp = await client().messages.create({
    model: MODEL,
    max_tokens: 2048,
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> },
    },
    system: instrucoes(titular, conjuge),
    messages: [{ role: "user", content: [bloco, { type: "text", text: "Identifique este arquivo." }] }],
  });
  if (resp.stop_reason === "refusal") return null;
  const texto = resp.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return normalizar(texto);
}

export type ArquivoLido = { docId: string; resumo: string; destino: string; legivel: boolean };

const NAO_ABRIU = "arquivo que não consegui abrir (formato, tamanho ou senha) — peça de novo como foto ou PDF comum; o consultor também confere";

/**
 * Lê os arquivos do WhatsApp ainda não lidos deste lead, reclassifica nos
 * documentos e registra na timeline (evento `documento_lido`). Todo arquivo
 * sai da fila de não lidos — inclusive o que falha (senha, erro da API,
 * formato): esse vira "não consegui abrir", pra Heloísa pedir de novo, em vez
 * de ficar preso sendo relido a cada mensagem.
 */
export async function lerDocumentosPendentes(leadId: string): Promise<void> {
  const [lead] = await db
    .select({ nome: leads.nome, conjugeNome: leads.conjugeNome })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!lead) return;
  const pendentes = await db
    .select({ id: leadDocumentos.id, storagePath: leadDocumentos.storagePath, mime: leadDocumentos.mime })
    .from(leadDocumentos)
    .where(and(eq(leadDocumentos.leadId, leadId), eq(leadDocumentos.tipo, TIPO_NAO_LIDO)))
    .orderBy(leadDocumentos.createdAt)
    .limit(MAX_POR_RODADA);
  if (!pendentes.length) return;

  const lerUm = async (d: (typeof pendentes)[number]) => {
      let leitura: Leitura | null = null;
      try {
        leitura = await lerArquivo(d.storagePath, d.mime ?? "", lead.nome, lead.conjugeNome ?? null);
      } catch (e) {
        console.error("[documentos] leitura falhou:", d.id, e);
      }
      try {
        const destino = leitura ? destinoDocumento(leitura.tipo, leitura.pessoa) : null;
        const set = destino
          ? { tipo: destino.tipo, categoria: destino.categoria, rotulo: `${destino.rotulo} (WhatsApp)` }
          : {
              tipo: "whatsapp_outro",
              rotulo: leitura ? "Outro arquivo enviado pelo WhatsApp" : "Arquivo do WhatsApp (não consegui abrir — conferir)",
            };
        await db.update(leadDocumentos).set(set).where(eq(leadDocumentos.id, d.id));
        const destinoTxt = destino?.rotulo ?? (leitura ? "outro arquivo (não é da lista essencial)" : NAO_ABRIU);
        const resumo = leitura?.resumo || (leitura ? "arquivo sem identificação" : "não abriu");
        await db.insert(interacoes).values({
          leadId,
          autorId: null,
          tipo: "evento_sistema",
          conteudo: `📎 Documento lido pela Heloísa: ${destino?.rotulo ?? (leitura ? "não é documento essencial" : "não consegui abrir o arquivo")} — ${resumo}${leitura && !leitura.legivel ? " (ILEGÍVEL)" : ""}`,
          metadata: {
            kind: "documento_lido",
            canal: "whatsapp_ia",
            doc_id: d.id,
            storage_path: d.storagePath,
            destino: destinoTxt,
            resumo,
            tipo_lido: leitura?.tipo ?? null,
            pessoa: leitura?.pessoa ?? null,
            legivel: leitura ? leitura.legivel : null,
            emissao: leitura?.data_emissao ?? null,
            fecho: leitura?.tipo === "matricula" ? leitura.fecho_da_certidao : null,
            conjuge_citado: leitura?.conjuge_citado || null,
            nome_no_documento: leitura?.nome_no_documento ?? null,
          } as never,
        });
      } catch (e) {
        console.error("[documentos] registro da leitura falhou:", d.id, e);
      }
  };
  for (let i = 0; i < pendentes.length; i += EM_PARALELO) {
    await Promise.all(pendentes.slice(i, i + EM_PARALELO).map(lerUm));
  }
}

/**
 * O que foi lido dos arquivos deste lote (pelos caminhos no storage), venha a
 * leitura desta rodada ou de uma anterior que foi superada por mensagem nova —
 * assim a Heloísa sempre comenta os arquivos que o cliente acabou de mandar.
 */
export async function leiturasDosArquivos(leadId: string, storagePaths: string[]): Promise<ArquivoLido[]> {
  if (!storagePaths.length) return [];
  const rows = await db
    .select({ metadata: interacoes.metadata })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'documento_lido'`,
        inArray(sql`${interacoes.metadata} ->> 'storage_path'`, storagePaths),
      ),
    )
    .orderBy(desc(interacoes.criadoEm));
  const vistos = new Set<string>();
  const out: ArquivoLido[] = [];
  for (const r of rows) {
    const m = (r.metadata ?? {}) as {
      doc_id?: string;
      storage_path?: string;
      destino?: string;
      resumo?: string;
      legivel?: boolean | null;
    };
    if (!m.storage_path || vistos.has(m.storage_path)) continue;
    vistos.add(m.storage_path);
    out.push({
      docId: m.doc_id ?? "",
      resumo: m.resumo ?? "",
      destino: m.destino ?? "arquivo",
      legivel: m.legivel !== false,
    });
  }
  return out;
}

/** Situação da documentação essencial do lead (docs + leituras da IA). */
export async function situacaoDocumentos(leadId: string): Promise<{
  itens: StatusItem[];
  faltando: StatusItem[];
  completo: boolean;
  algumRecebido: boolean;
  /** Cônjuge/companheiro citado em algum documento lido. */
  conjugeCitado: string | null;
}> {
  const [lead] = await db
    .select({ estadoCivil: leads.estadoCivil, conjugeCompoeRenda: leads.conjugeCompoeRenda })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  const docs = await db
    .select({ id: leadDocumentos.id, tipo: leadDocumentos.tipo, rotulo: leadDocumentos.rotulo })
    .from(leadDocumentos)
    .where(eq(leadDocumentos.leadId, leadId));
  const ids = docs.map((d) => d.id);
  const leituras = ids.length
    ? await db
        .select({ metadata: interacoes.metadata })
        .from(interacoes)
        .where(
          and(
            eq(interacoes.leadId, leadId),
            eq(interacoes.tipo, "evento_sistema"),
            sql`${interacoes.metadata} ->> 'kind' = 'documento_lido'`,
          ),
        )
    : [];
  const porDoc = new Map<string, { legivel: boolean | null; emissao: string | null; fecho: boolean | null }>();
  let conjugeCitado: string | null = null;
  for (const l of leituras) {
    const m = (l.metadata ?? {}) as {
      doc_id?: string;
      legivel?: boolean | null;
      emissao?: string | null;
      fecho?: boolean | null;
      conjuge_citado?: string | null;
    };
    if (m.doc_id) porDoc.set(m.doc_id, { legivel: m.legivel ?? null, emissao: m.emissao ?? null, fecho: m.fecho ?? null });
    if (m.conjuge_citado) conjugeCitado = m.conjuge_citado;
  }
  const recebidos: DocRecebido[] = docs.map((d) => ({
    tipo: d.tipo,
    rotulo: d.rotulo,
    legivel: porDoc.get(d.id)?.legivel ?? null,
    emissao: porDoc.get(d.id)?.emissao ?? null,
    fecho: porDoc.get(d.id)?.fecho ?? null,
  }));
  const dispensa = await db
    .select({ metadata: interacoes.metadata })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        sql`${interacoes.metadata} ->> 'kind' = 'irpf_nao_declara'`,
      ),
    );
  const irDispensado = {
    titular: dispensa.some((d) => (d.metadata as { pessoa?: string } | null)?.pessoa !== "conjuge"),
    conjuge: dispensa.some((d) => (d.metadata as { pessoa?: string } | null)?.pessoa === "conjuge"),
  };
  const itens = statusEssenciais(
    { estadoCivil: lead?.estadoCivil ?? null, conjugeCompoeRenda: lead?.conjugeCompoeRenda ?? null },
    recebidos,
    { irDispensado },
  );
  const faltando = itens.filter((i) => !i.ok);
  return {
    itens,
    faltando,
    completo: faltando.length === 0,
    algumRecebido: docs.some((d) => d.tipo !== "whatsapp_outro"),
    conjugeCitado,
  };
}
