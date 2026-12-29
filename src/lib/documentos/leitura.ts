import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";

import { interacoes, leadDocumentos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import {
  destinoDocumento,
  documentoTrocado,
  nomeDeOutraPessoa,
  PESSOAS_LIDAS,
  statusEssenciais,
  TIPOS_LIDOS,
  type DocRecebido,
  type PerfilDocs,
  type PessoaLida,
  type StatusItem,
  type TipoLido,
} from "@/lib/documentos/essenciais";
import { CHAVE_OUTROS } from "@/lib/documentos/lista";
import { comReserva, formatoFalhou, MODELO_RESERVA } from "@/lib/ia/modelos";
import { chaveLigadaPara } from "@/lib/whatsapp/chaves";
import { abrirMidiaParaIA } from "@/lib/whatsapp/midia";

// Leitura dos arquivos que o cliente manda (WhatsApp e página de documentos): a
// IA identifica o documento, de quem é, se dá para ler e, na matrícula, se
// faltam páginas. O que chega pelo WhatsApp é reclassificado nos documentos do
// lead; o que chega pela página fica onde o cliente colocou (só "Outros" é
// reclassificado). A leitura fica na timeline. Só ORGANIZA — não analisa
// crédito nem aprova nada.

/** Arquivos ainda não lidos têm este tipo (gravado por salvarMidiaNoLead). */
const TIPO_NAO_LIDO = "whatsapp";
// Cliente costuma mandar o documento em várias fotos (matrícula, IR, extratos):
// lê até 24 por rodada, 4 de cada vez.
export const MAX_POR_RODADA = 24;
const EM_PARALELO = 4;

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!_client) _client = new Anthropic({ maxRetries: 3 });
  return _client;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "tipo",
    "pessoa",
    "legivel",
    "data_emissao",
    "nome_no_documento",
    "resumo",
    "paginas_neste_arquivo",
    "pagina_total",
    "continua",
    "conjuge_citado",
  ],
  properties: {
    tipo: { type: "string", enum: [...TIPOS_LIDOS] },
    pessoa: { type: "string", enum: [...PESSOAS_LIDAS] },
    legivel: { type: "boolean" },
    data_emissao: { anyOf: [{ type: "string" }, { type: "null" }] },
    nome_no_documento: { anyOf: [{ type: "string" }, { type: "null" }] },
    resumo: { type: "string" },
    paginas_neste_arquivo: { type: "integer" },
    pagina_total: { type: "integer" },
    continua: { type: "boolean" },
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
  /** Só matrícula (0 = não sei): páginas dela neste arquivo e total impresso. */
  paginas_neste_arquivo: number;
  pagina_total: number;
  /** Só matrícula: a última página deste arquivo avisa que continua em outra. */
  continua: boolean;
  /** Cônjuge/companheiro(a) citado no documento, ou "". */
  conjuge_citado: string;
};

function instrucoes(titular: string, conjuge: string | null): string {
  return `Você organiza documentos de clientes de crédito com garantia de imóvel. Recebe UM arquivo (foto ou PDF) e identifica o que é.

O arquivo pode ser uma FOTO de celular e pode ser só UMA PÁGINA de um documento maior (matrícula, declaração de IR e extratos costumam vir em várias fotos): identifique pelo conteúdo daquela página.

Tipos:
- matricula: matrícula do imóvel, certidão de matrícula ou de ônus reais (cartório de registro de imóveis). Vale também a cópia para simples conferência ou de visualização, e a antiga.
- escritura: escritura pública do imóvel (compra e venda, doação), lavrada em tabelionato de notas. É outro documento: não é a matrícula.
- iptu: carnê ou capa do IPTU / espelho do cadastro imobiliário da prefeitura.
- identidade: RG, CNH, RNE ou documento de identidade.
- irpf_declaracao: páginas da declaração de Imposto de Renda Pessoa Física.
- irpf_recibo: recibo de entrega da declaração de Imposto de Renda.
- irpf_completo: um só arquivo com a declaração E o recibo de entrega.
- extrato_bancario: extrato de conta de pessoa física.
- extrato_pj: extrato de conta de empresa (razão social ou CNPJ no titular da conta).
- comprovante_renda: holerite, contracheque, extrato de benefício do INSS, pró-labore.
- certidao_estado_civil: certidão de casamento, de nascimento ou de óbito, escritura ou declaração de união estável.
- comprovante_residencia: conta de luz, água, telefone, internet ou gás, com endereço.
- contrato_social: contrato social, alteração contratual, estatuto ou requerimento de empresário.
- declaracao_faturamento: declaração ou relação de faturamento da empresa.
- balanco_dre: balanço patrimonial ou DRE (demonstração do resultado).
- balancete: balancete de verificação.
- saldo_devedor: extrato, boleto ou tela com o saldo devedor do financiamento do imóvel.
- quitacao_loteadora: termo, recibo ou declaração de quitação do lote com a loteadora ou incorporadora.
- foto_imovel: foto do imóvel (fachada, cômodos, terreno, rua).
- outro: qualquer outra coisa (proposta de banco, print de conversa…).

Pessoas: o titular é "${titular}"${conjuge ? `; o cônjuge é "${conjuge}"` : ""}. Use "titular" ou "conjuge" quando o nome no documento bater; "outra" se for de outra pessoa; "nao_identificado" se não houver nome (matrícula e IPTU são do imóvel: use "titular").

- legivel: false se estiver borrado, cortado a ponto de não dar pra ler os dados principais, com reflexo cobrindo o texto, ou escuro demais. Foto torta ou com fundo aparecendo, mas lendo bem, é legível.
- data_emissao: data de emissão no formato AAAA-MM-DD quando aparecer; senão null. Na MATRÍCULA, só a data de emissão da certidão (junto da certificação, assinatura ou selo) — nunca a data de um registro (R.) ou averbação (Av.).
- paginas_neste_arquivo: só para matrícula, quantas páginas ou fichas DELA aparecem neste arquivo (frente e verso contam como duas); 0 nos outros documentos.
- pagina_total: só para matrícula, o total de páginas impresso no próprio documento ("página 1 de 4", "1/4", "fls. 2/3" → 4, 4, 3). 0 se não estiver escrito — nunca estime.
- continua: só para matrícula. true apenas quando a ÚLTIMA página deste arquivo avisa que segue em outra ("continua no verso", "segue na ficha 2", "vide verso") e essa outra não está no arquivo. Falta de carimbo, de assinatura ou de certificação final NÃO é motivo para true. Outros documentos: false.
- conjuge_citado: nome do cônjuge ou companheiro(a) do titular quando o documento citar (ex.: declaração de IR, certidão, matrícula); senão "".
- nome_no_documento: o nome principal que aparece, ou null.
- resumo: uma frase curta e objetiva do que é o arquivo (ex.: "Matrícula 12.345 do 1º RI de Blumenau, emitida em 10/11/2026"). Não avalie crédito nem comente ônus, dívidas ou valores.`;
}

const inteiro = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), 200) : 0;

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
      paginas_neste_arquivo: inteiro(o.paginas_neste_arquivo),
      pagina_total: inteiro(o.pagina_total),
      continua: o.continua === true,
      conjuge_citado: typeof o.conjuge_citado === "string" ? o.conjuge_citado.trim().slice(0, 120) : "",
    };
  } catch {
    return null;
  }
}

/**
 * Por que o arquivo não foi lido. `senha` e `nao_abre` são do arquivo (o
 * cliente precisa mandar de novo); `nao_conferido` abre para uma pessoa, só a
 * leitura automática não deu conta (tamanho, por exemplo).
 */
type MotivoNaoLido = "senha" | "nao_abre" | "nao_conferido";

/** O maior PDF que cabe numa requisição da API (32 MB, contando o base64). */
const MAX_PDF_LEITURA = 22 * 1024 * 1024;

/**
 * Erro da API causado pelo ARQUIVO (senha, corrompido, páginas demais), e não
 * pelo serviço. Erro 400 também sai por falta de crédito ou configuração, então
 * a mensagem precisa falar do arquivo.
 */
export function motivoDoErro(e: unknown): MotivoNaoLido | null {
  if (!(e instanceof Anthropic.APIError)) return null;
  if (e.status === 413) return "nao_conferido";
  if (e.status !== 400) return null;
  const msg = e.message;
  if (/password|encrypt/i.test(msg)) return "senha";
  if (/too (large|long|many)|exceed|maximum/i.test(msg) && /pdf|page|image|document|token|prompt/i.test(msg)) return "nao_conferido";
  return /pdf|image|document|base64/i.test(msg) ? "nao_abre" : null;
}

async function lerArquivo(
  storagePath: string,
  mime: string,
  titular: string,
  conjuge: string | null,
): Promise<Leitura | MotivoNaoLido> {
  const aberto = await abrirMidiaParaIA(storagePath, mime, MAX_PDF_LEITURA);
  if ("falha" in aberto) {
    if (aberto.falha === "indisponivel") throw new Error("arquivo indisponível no armazenamento");
    return aberto.falha === "tamanho" ? "nao_conferido" : "nao_abre";
  }
  const { bloco } = aberto;
  const pedir = (modelo: string, pedido?: Anthropic.RequestOptions) => client().messages.create({
    model: modelo,
    max_tokens: 2048,
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> },
    },
    system: instrucoes(titular, conjuge),
    messages: [{ role: "user", content: [bloco, { type: "text", text: "Identifique este arquivo." }] }],
  }, pedido);
  let resp = await comReserva(pedir);
  if (resp.stop_reason === "refusal" || formatoFalhou(resp.stop_reason)) resp = await pedir(MODELO_RESERVA);
  if (resp.stop_reason === "refusal" || formatoFalhou(resp.stop_reason)) return "nao_conferido";
  const texto = resp.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return normalizar(texto) ?? "nao_conferido";
}

export type ArquivoLido = { docId: string; resumo: string; destino: string; legivel: boolean };

/** O que a Heloísa recebe sobre um arquivo que não foi lido. */
const NAO_LIDO: Record<MotivoNaoLido, string> = {
  senha: "arquivo protegido por senha — peça de novo sem a senha, ou uma foto de cada página",
  nao_abre: "arquivo que não abre — peça de novo como foto ou PDF comum",
  nao_conferido: "arquivo que a leitura automática não conseguiu conferir — o consultor confere; não precisa pedir de novo",
};
const NAO_LIDO_TIMELINE: Record<MotivoNaoLido, string> = {
  senha: "está protegido por senha; o cliente precisa mandar de novo",
  nao_abre: "não abre; o cliente precisa mandar de novo",
  nao_conferido: "não pôde ser conferido automaticamente. Veja se está certo",
};

type DocPendente = { id: string; tipo: string; storagePath: string; mime: string | null; criadoEm: Date };

/** Uma leitura em andamento segura o arquivo por este tempo. */
const REIVINDICACAO_MS = 10 * 60_000;
/** Serviço fora do ar por mais que isto: o arquivo sai da fila sem leitura. */
const DESISTE_MS = 12 * 3_600_000;

/**
 * Reserva o arquivo para esta execução, no evento "documento recebido" dele: o
 * envio, a resposta de uma pergunta e o cron podem chamar a leitura ao mesmo
 * tempo. False = outra execução já está lendo.
 */
async function reservarLeitura(leadId: string, storagePath: string): Promise<boolean> {
  const agora = Date.now();
  const doArquivo = sql`lead_id = ${leadId} AND tipo::text = 'documento_recebido' AND metadata ->> 'storagePath' = ${storagePath}`;
  const pegou = (await db.execute(sql`
    UPDATE public.interacoes
    SET metadata = metadata || jsonb_build_object('leitura_claim', ${agora}::bigint)
    WHERE ${doArquivo}
      AND coalesce((metadata ->> 'leitura_claim')::bigint, 0) < ${agora - REIVINDICACAO_MS}::bigint
    RETURNING id
  `)) as unknown as unknown[];
  if (pegou.length) return true;
  const existe = (await db.execute(
    sql`SELECT 1 FROM public.interacoes WHERE ${doArquivo} LIMIT 1`,
  )) as unknown as unknown[];
  return !existe.length;
}

/** Fotos do imóvel não precisam de leitura (nem gastam IA). */
const TIPOS_SEM_LEITURA = ["fotos_imovel"];

/** Arquivos ainda sem leitura: os do WhatsApp (tipo provisório) ou os da página. */
async function pendentesDeLeitura(leadId: string, origem: "whatsapp" | "portal"): Promise<DocPendente[]> {
  const filtro =
    origem === "whatsapp"
      ? eq(leadDocumentos.tipo, TIPO_NAO_LIDO)
      : and(
          eq(leadDocumentos.origem, "portal"),
          notInArray(leadDocumentos.tipo, TIPOS_SEM_LEITURA),
          sql`not exists (
            select 1 from ${interacoes} i
            where i.lead_id = ${leadDocumentos.leadId}
              and i.tipo::text = 'evento_sistema'
              and i.metadata ->> 'kind' = 'documento_lido'
              and i.metadata ->> 'doc_id' = ${leadDocumentos.id}::text
          )`,
        );
  return db
    .select({
      id: leadDocumentos.id,
      tipo: leadDocumentos.tipo,
      storagePath: leadDocumentos.storagePath,
      mime: leadDocumentos.mime,
      criadoEm: leadDocumentos.createdAt,
    })
    .from(leadDocumentos)
    .where(and(eq(leadDocumentos.leadId, leadId), filtro))
    .orderBy(leadDocumentos.createdAt)
    .limit(MAX_POR_RODADA);
}

/**
 * Lê os arquivos ainda não lidos deste lead e registra na timeline (evento
 * `documento_lido`). Todo arquivo sai da fila — inclusive o que não abre
 * (senha, formato): esse fica registrado como tal, em vez de ser relido para
 * sempre. Só a falha do serviço deixa o arquivo da página na fila (o cron tenta
 * de novo). Devolve quantos leu.
 */
export async function lerDocumentosPendentes(
  leadId: string,
  origem: "whatsapp" | "portal" = "whatsapp",
  /** Pula o que outra execução já está lendo (na página é sempre assim). */
  opts: { reservar?: boolean } = {},
): Promise<number> {
  const [lead] = await db
    .select({
      nome: leads.nome,
      conjugeNome: leads.conjugeNome,
      conjugeCompoeRenda: leads.conjugeCompoeRenda,
      estadoCivil: leads.estadoCivil,
      imovelTitular: leads.imovelTitular,
      titularidadeNaConversa: leads.qualifTitularidade,
    })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!lead) return 0;
  const pendentes = await pendentesDeLeitura(leadId, origem);

  let lidos = 0;
  const lerUm = async (d: DocPendente) => {
    let resultado: Leitura | MotivoNaoLido;
    try {
      if ((origem === "portal" || opts.reservar) && !(await reservarLeitura(leadId, d.storagePath))) return;
      resultado = await lerArquivo(d.storagePath, d.mime ?? "", lead.nome, lead.conjugeNome ?? null);
    } catch (e) {
      const motivo = motivoDoErro(e);
      console.error("[documentos] leitura falhou:", d.id, motivo ?? "serviço", e instanceof Error ? e.message : e);
      // Falha do serviço (não do arquivo): o cron da pré-análise tenta de novo.
      if (!motivo && origem === "portal" && Date.now() - d.criadoEm.getTime() < DESISTE_MS) return;
      resultado = motivo ?? "nao_conferido";
    }
    const leitura = typeof resultado === "string" ? null : resultado;
    const motivo = typeof resultado === "string" ? resultado : null;
    lidos++;
    try {
      const destino = leitura ? destinoDocumento(leitura.tipo, leitura.pessoa, lead) : null;
      const doWhatsApp = origem === "whatsapp";
      if (doWhatsApp) {
        const set = destino
          ? { tipo: destino.tipo, categoria: destino.categoria, rotulo: `${destino.rotulo} (WhatsApp)` }
          : {
              tipo: "whatsapp_outro",
              rotulo: leitura ? "Outro arquivo enviado pelo WhatsApp" : "Arquivo do WhatsApp (não consegui abrir — conferir)",
            };
        await db.update(leadDocumentos).set(set).where(eq(leadDocumentos.id, d.id));
      } else if (d.tipo === CHAVE_OUTROS && destino) {
        await db
          .update(leadDocumentos)
          .set({ tipo: destino.tipo, categoria: destino.categoria, rotulo: destino.rotulo })
          .where(eq(leadDocumentos.id, d.id));
      }
      const destinoTxt = destino?.rotulo ?? (motivo ? NAO_LIDO[motivo] : "outro arquivo (não é da lista)");
      const resumo = leitura?.resumo || (leitura ? "arquivo sem identificação" : "não foi lido");
      const matricula = leitura?.tipo === "matricula" ? leitura : null;
      await db.insert(interacoes).values({
        leadId,
        autorId: null,
        tipo: "evento_sistema",
        conteudo: leitura
          ? `📎 Documento lido pela Heloísa: ${destino?.rotulo ?? "não é da lista"} — ${resumo}${leitura.legivel ? "" : " (DIFÍCIL DE LER)"}`
          : `📎 Um arquivo que o cliente mandou ${NAO_LIDO_TIMELINE[motivo!]}. Ele está nos documentos do lead.`,
        metadata: {
          kind: "documento_lido",
          canal: doWhatsApp ? "whatsapp_ia" : "portal",
          doc_id: d.id,
          storage_path: d.storagePath,
          destino: destinoTxt,
          resumo,
          tipo_lido: leitura?.tipo ?? null,
          pessoa: leitura?.pessoa ?? null,
          // `nao_conferido` abre para uma pessoa: conta como recebido, sem leitura.
          legivel: leitura ? leitura.legivel : motivo === "nao_conferido" ? null : false,
          nao_lido: motivo,
          emissao: leitura?.data_emissao ?? null,
          paginas: matricula?.paginas_neste_arquivo ?? null,
          paginas_total: matricula?.pagina_total ?? null,
          continua: matricula?.continua ?? null,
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
  return lidos;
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

/** Colunas do lead que definem a lista de documentos dele. */
export const CAMPOS_PERFIL_DOCS = {
  estadoCivil: leads.estadoCivil,
  conjugeCompoeRenda: leads.conjugeCompoeRenda,
  ocupacao: leads.ocupacao,
  tipoPessoa: leads.tipoPessoa,
  situacaoImovel: leads.situacaoImovel,
  saldoDevedorCentavos: leads.saldoDevedorCentavos,
  tipoImovel: leads.tipoImovel,
  imovelTitular: leads.imovelTitular,
  titularidadeNaConversa: leads.qualifTitularidade,
  conjugeOcupacao: leads.conjugeOcupacao,
  conjugeWhatsapp: leads.conjugeWhatsapp,
  conjugeEmail: leads.conjugeEmail,
};

/** Depois de pedir as páginas da matrícula, quanto esperar antes de seguir sem elas. */
export const ESPERA_PAGINAS_MS = 12 * 60 * 60 * 1000;

/** `ilegivel` e `senha` precisam vir de novo; `nao_reconhecido` fica guardado para o consultor. */
export type ArquivoSemLugar = { id: string; nome: string; motivo: "senha" | "ilegivel" | "nao_reconhecido" };

/** Situação da documentação essencial do lead (docs + leituras da IA). */
export async function situacaoDocumentos(leadId: string): Promise<{
  /** O que define a lista deste cliente (as mesmas colunas para toda tela). */
  perfil: PerfilDocs;
  itens: StatusItem[];
  faltando: StatusItem[];
  /** Chegaram todos os DOCUMENTOS. O contato do cônjuge não segura a análise. */
  completo: boolean;
  /** Telefone e e-mail do cônjuge que ainda faltam (inteiros ou um dos dois). */
  contatoFalta: StatusItem | null;
  algumRecebido: boolean;
  /** Cônjuge/companheiro citado em algum documento lido. */
  conjugeCitado: string | null;
  /** Já pedimos ao cliente as páginas que faltam na matrícula? */
  paginasJaPedidas: boolean;
  /** Quem o cliente disse que não declara Imposto de Renda. */
  irDispensado: { titular: boolean; conjuge: boolean };
  /** Tem arquivo da página ainda na fila de leitura. */
  lendo: boolean;
  /** Quais são (ids). */
  naFila: string[];
  /** Arquivos da página que a leitura não pôs em nenhum documento, e por quê. */
  semLugar: ArquivoSemLugar[];
  /** Arquivos em nome de outra pessoa que o cliente ainda não foi avisado (piloto). */
  deOutraPessoa: string[];
}> {
  const [lead] = await db
    .select({
      ...CAMPOS_PERFIL_DOCS,
      nome: leads.nome,
      conjugeNome: leads.conjugeNome,
      whatsapp: leads.whatsapp,
    })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  const docs = await db
    .select({
      id: leadDocumentos.id,
      tipo: leadDocumentos.tipo,
      rotulo: leadDocumentos.rotulo,
      nome: leadDocumentos.filenameOriginal,
      origem: leadDocumentos.origem,
      criadoEm: leadDocumentos.createdAt,
    })
    .from(leadDocumentos)
    .where(eq(leadDocumentos.leadId, leadId));
  const eventos = await db
    .select({ metadata: interacoes.metadata, criadoEm: interacoes.criadoEm })
    .from(interacoes)
    .where(
      and(
        eq(interacoes.leadId, leadId),
        eq(interacoes.tipo, "evento_sistema"),
        inArray(sql`${interacoes.metadata} ->> 'kind'`, [
          "documento_lido",
          "irpf_nao_declara",
          "matricula_paginas_pedidas",
          "piloto_ia",
          "piloto_ia_saiu",
          "piloto_outra_pessoa_avisada",
        ]),
      ),
    );
  type Evento = {
    kind?: string;
    doc_id?: string;
    legivel?: boolean | null;
    nao_lido?: string | null;
    tipo_lido?: string | null;
    paginas?: number | null;
    paginas_total?: number | null;
    continua?: boolean | null;
    conjuge_citado?: string | null;
    pessoa?: string;
    nome_no_documento?: string | null;
    doc_ids?: string[];
  };
  const porDoc = new Map<string, Evento>();
  const irDispensado = { titular: false, conjuge: false };
  let conjugeCitado: string | null = null;
  let paginasPedidasEm: Date | null = null;
  let piloto: { kind: string; em: Date } | null = null;
  const avisadoEm = new Map<string, Date>();
  for (const e of eventos) {
    const m = (e.metadata ?? {}) as Evento;
    if (m.kind === "piloto_ia" || m.kind === "piloto_ia_saiu") {
      if (!piloto || e.criadoEm > piloto.em) piloto = { kind: m.kind, em: e.criadoEm };
    } else if (m.kind === "piloto_outra_pessoa_avisada") {
      for (const id of m.doc_ids ?? []) avisadoEm.set(id, e.criadoEm);
    } else if (m.kind === "documento_lido") {
      if (m.doc_id) porDoc.set(m.doc_id, m);
      if (m.conjuge_citado) conjugeCitado = m.conjuge_citado;
    } else if (m.kind === "irpf_nao_declara") {
      irDispensado[m.pessoa === "conjuge" ? "conjuge" : "titular"] = true;
    } else if (!paginasPedidasEm || e.criadoEm > paginasPedidasEm) {
      paginasPedidasEm = e.criadoEm;
    }
  }
  // Só no piloto de atendimento por IA: documento pessoal de outra pessoa é
  // apontado ao cliente uma vez. Passado o prazo sem troca, vale como está e o
  // consultor fica sabendo (mesma regra das páginas da matrícula). Quem saiu do
  // piloto já está com o consultor: vale como está, com a observação para ele.
  const saiuDoPiloto = piloto?.kind === "piloto_ia_saiu";
  const conferePessoa =
    !!lead && !!piloto && chaveLigadaPara(process.env.PILOTO_IA, lead.whatsapp ?? "");
  const deOutraPessoa: string[] = [];
  const recebidos: DocRecebido[] = docs.map((d) => {
    const l = porDoc.get(d.id);
    const outro = conferePessoa
      ? nomeDeOutraPessoa({ tipoLido: l?.tipo_lido, pessoa: l?.pessoa, nome: l?.nome_no_documento, item: d.tipo }, lead)
      : null;
    const avisado = avisadoEm.get(d.id);
    const aceito =
      !!outro && (saiuDoPiloto || (!!avisado && Date.now() - avisado.getTime() > ESPERA_PAGINAS_MS));
    if (outro && !avisado && !saiuDoPiloto) deOutraPessoa.push(d.id);
    return {
      outraPessoa: aceito ? null : outro,
      outraPessoaAceita: aceito ? outro : null,
      tipo: d.tipo,
      rotulo: d.rotulo,
      legivel: l?.legivel ?? null,
      tipoLido: l?.tipo_lido ?? null,
      comSenha: l?.nao_lido === "senha",
      // Só o que o cliente pôs no item pela página pode estar trocado.
      outroDocumento: d.origem === "portal" ? documentoTrocado(d.tipo, l?.tipo_lido) : null,
      paginas: l?.paginas ?? null,
      paginasTotal: l?.paginas_total ?? null,
      continua: l?.continua ?? null,
    };
  });
  // As páginas da matrícula são pedidas uma vez. Chegou outro arquivo depois do
  // pedido, ou passaram 12h: segue com o que tem, e o consultor fica sabendo.
  const pedidas = paginasPedidasEm;
  const matriculaPaginasPedidas =
    !!pedidas &&
    (Date.now() - pedidas.getTime() > ESPERA_PAGINAS_MS ||
      docs.some((d) => d.tipo === "matricula" && d.criadoEm > pedidas));
  const perfil: PerfilDocs = lead ?? { estadoCivil: null, conjugeCompoeRenda: null };
  const itens = statusEssenciais(perfil, recebidos, { irDispensado, matriculaPaginasPedidas });
  const faltando = itens.filter((i) => !i.ok);
  const naFila = docs
    .filter(
      (d) =>
        d.origem === "portal" &&
        !TIPOS_SEM_LEITURA.includes(d.tipo) &&
        !porDoc.has(d.id) &&
        Date.now() - d.criadoEm.getTime() < DESISTE_MS,
    )
    .map((d) => d.id);
  const semLugar = docs.flatMap((d): ArquivoSemLugar[] => {
    const l = porDoc.get(d.id);
    if (d.origem !== "portal" || d.tipo !== CHAVE_OUTROS || !l) return [];
    const motivo = l.nao_lido === "senha" ? "senha" : l.legivel === false ? "ilegivel" : "nao_reconhecido";
    return [{ id: d.id, nome: d.nome ?? d.rotulo, motivo }];
  });
  return {
    perfil,
    itens,
    faltando,
    completo: faltando.every((i) => i.dado),
    contatoFalta: faltando.find((i) => i.dado) ?? null,
    algumRecebido: docs.some((d) => d.tipo !== "whatsapp_outro"),
    conjugeCitado,
    paginasJaPedidas: !!paginasPedidasEm,
    irDispensado,
    deOutraPessoa,
    lendo: naFila.length > 0,
    naFila,
    semLugar,
  };
}
