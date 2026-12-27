import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";

import { interacoes, leadDocumentos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
import { motivoDoErro } from "@/lib/documentos/leitura";
import { TIPOS_ONUS, type DadosExtraidos, type TipoOnus } from "@/lib/pre-analise/politica";
import { blocoMidiaParaIA } from "@/lib/whatsapp/midia";

// Extração dos dados da documentação essencial pra pré-análise. A IA só LÊ e
// devolve os campos (formato fixo); quem avalia é src/lib/pre-analise/politica.ts.
// Opus 5.5: a matrícula (ônus, averbações, cancelamentos) é a leitura mais
// delicada — vale o modelo mais forte. Roda fora do caminho da conversa
// (cron/botão), então latência não importa.

const MODEL = "claude-opus-5-5";
const MAX_ARQUIVOS = 60;
/** Teto do conteúdo em base64 por requisição (limite da API é 32 MB). */
const MAX_BYTES_B64 = 24 * 1024 * 1024;

// Na ordem de importância: se o conjunto passar do teto, o que fica de fora é o
// fim da lista, nunca a matrícula.
const TIPOS_ANALISE = [
  "matricula",
  "identidade",
  "iptu",
  "irpf",
  "extratos_bancarios",
  "conjuge_identidade",
  "conjuge_irpf",
  "conjuge_extratos",
  "holerites",
  "conjuge_holerites",
];

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (!_client) _client = new Anthropic({ maxRetries: 3 });
  return _client;
}

const str = { type: "string" };
const num = { type: "number" };
const bool = { type: "boolean" };
const obj = (props: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(props),
  properties: props,
});

const SCHEMA = obj({
  matricula: obj({
    lida: bool,
    completa: bool,
    paginas_faltando: str,
    data_aquisicao: str,
    numero: str,
    cartorio: str,
    data_certidao: str,
    proprietarios: { type: "array", items: obj({ nome: str, documento: str }) },
    onus: {
      type: "array",
      items: obj({ tipo: { type: "string", enum: [...TIPOS_ONUS] }, ativo: bool, descricao: str }),
    },
  }),
  iptu: obj({ lido: bool, endereco: str, area_construida_m2: num, valor_venal: num }),
  titular: obj({ nome: str, cpf: str, data_nascimento: str }),
  conjuge: obj({ nome: str, cpf: str, data_nascimento: str }),
  ir_titular: obj({
    lido: bool,
    renda_tributavel_anual: num,
    rendimentos_isentos_anual: num,
    imovel_declarado: bool,
    dividas_declaradas: num,
  }),
  extratos_titular: obj({
    lidos: bool,
    meses: num,
    media_recorrente_mensal: num,
    entradas_pontuais: { type: "array", items: obj({ data: str, valor: num, descricao: str }) },
    sinais_aperto: { type: "array", items: str },
  }),
  renda_conjuge: obj({ renda_tributavel_anual: num, media_entradas_mensal: num }),
  debitos_receita_pgfn: obj({ encontrado: bool, descricao: str }),
  companheiro_ou_conjuge_citado: str,
  inconsistencias: { type: "array", items: obj({ texto: str, importante: bool }) },
});

function instrucoes(titular: string, conjuge: string | null, valorImovel: number | null): string {
  return `Você extrai dados de documentos de um cliente de crédito com garantia de imóvel, para a análise preliminar de um consultor. Só EXTRAIA — não avalie se o crédito deve ser aprovado.

Titular: "${titular}".${conjuge ? ` Cônjuge: "${conjuge}".` : ""}${valorImovel ? ` Valor do imóvel informado pelo cliente: R$ ${valorImovel.toLocaleString("pt-BR")}.` : ""}
Os arquivos vêm marcados com o tipo e muitas vezes são FOTOS de páginas avulsas (matrícula, IR e extratos em várias fotos): junte as páginas do mesmo documento.

Regras:
- Valores em reais (número, sem centavos de formatação). Datas no formato AAAA-MM-DD. Desconhecido: "" para texto, 0 para número, false para "lido".
- matricula.onus: cada registro (R.) ou averbação (Av.) que seja ônus ou restrição: alienação fiduciária, hipoteca, penhora, indisponibilidade, usufruto, cláusula de inalienabilidade/impenhorabilidade, ação judicial averbada, arrolamento (Receita). ativo=false se houver averbação posterior de cancelamento, baixa, quitação ou extinção daquele ônus. descricao: credor/processo e número do registro, curto.
- matricula.proprietarios: os proprietários ATUAIS (depois da última transmissão), com CPF/CNPJ.
- matricula.data_certidao: data de EMISSÃO da certidão (no fecho, junto da certificação/assinatura/selo). Nunca a data de um registro (R.) ou averbação (Av.). Sem o fecho nos arquivos: "".
- matricula.completa: false só quando há EVIDÊNCIA de página faltando: "segue no verso" ou "continua na próxima ficha" sem a continuação, numeração de páginas ou fichas com salto, texto cortado; descreva em paginas_faltando (ex.: "verso não enviado"). Falta do fecho, certidão antiga ou cópia de simples conferência NÃO são página faltando: nesses casos, true.
- matricula.data_aquisicao: data do registro mais recente que transferiu o imóvel aos proprietários atuais.
- ir_titular: da declaração mais recente do titular. renda_tributavel_anual = rendimentos tributáveis; rendimentos_isentos_anual = isentos e não tributáveis + tributação exclusiva; imovel_declarado = o imóvel da garantia aparece em Bens e Direitos; dividas_declaradas = total de Dívidas e Ônus Reais.
- extratos_titular: meses = quantos meses os extratos cobrem. media_recorrente_mensal = média mensal só das entradas que se REPETEM (salário, pró-labore, recebimentos frequentes de clientes, aluguéis), sem transferência entre contas do próprio titular, resgate de aplicação, empréstimo recebido e SEM entradas grandes e isoladas. entradas_pontuais = essas entradas grandes isoladas (valor muito acima do padrão, que não se repete): data, valor e descrição (quem pagou). sinais_aperto = fatos objetivos como uso recorrente de cheque especial/limite, saldo negativo frequente, devolução de cheque ou débito, empréstimos recorrentes (frases curtas).
- renda_conjuge: só de quem compõe renda (IR e extratos do cônjuge), média só do que é recorrente.
- debitos_receita_pgfn: encontrado=true se algum documento informar débito em aberto, pendência ou inscrição em dívida ativa na Receita Federal ou PGFN (o recibo do IR costuma avisar); descricao curta com a data da informação.
- companheiro_ou_conjuge_citado: nome de cônjuge ou companheiro(a) citado nos documentos (IR, matrícula, certidão) do titular; "" se nenhum.
- inconsistencias: divergências objetivas entre documentos. importante=true só quando afeta a operação (nome ou CPF diferentes, imóvel com descrição que não bate, imóvel ausente no IR, estado civil divergente); detalhes cadastrais (bairro, órgão emissor, endereço de correspondência) = importante=false. Matrícula antiga ou de simples conferência não é inconsistência. Não liste documentos que faltam, não comente renda (há campos próprios) e não opine sobre crédito.`;
}

export type ExtracaoResultado = {
  dados: DadosExtraidos;
  arquivos: { id: string; tipo: string; rotulo: string }[];
  modelo: string;
};

function normalizar(o: Record<string, unknown>): DadosExtraidos {
  // Saída estruturada já garante o formato; isto só protege contra lixo.
  const d = o as unknown as DadosExtraidos;
  d.matricula.onus = (d.matricula.onus ?? []).filter((x) =>
    (TIPOS_ONUS as readonly string[]).includes(x.tipo as TipoOnus),
  );
  d.extratos_titular.sinais_aperto = (d.extratos_titular.sinais_aperto ?? []).slice(0, 8);
  d.extratos_titular.entradas_pontuais = (d.extratos_titular.entradas_pontuais ?? []).slice(0, 8);
  d.inconsistencias = (d.inconsistencias ?? []).slice(0, 12);
  return d;
}

/** O PDF abre sem senha? (Foto sempre passa.) */
async function pdfAbre(bloco: Anthropic.ImageBlockParam | Anthropic.DocumentBlockParam): Promise<boolean> {
  if (bloco.type !== "document" || bloco.source.type !== "base64") return true;
  return PDFDocument.load(Buffer.from(bloco.source.data, "base64")).then(
    () => true,
    () => false,
  );
}

/** Lê a documentação essencial do lead e devolve os dados extraídos. */
export async function extrairDadosDocumentos(leadId: string): Promise<ExtracaoResultado | null> {
  const [lead] = await db
    .select({ nome: leads.nome, conjugeNome: leads.conjugeNome, valorImovel: leads.valorImovelCentavos })
    .from(leads)
    .where(eq(leads.id, leadId))
    .limit(1);
  if (!lead) return null;
  const docs = await db
    .select({
      id: leadDocumentos.id,
      tipo: leadDocumentos.tipo,
      rotulo: leadDocumentos.rotulo,
      storagePath: leadDocumentos.storagePath,
      mime: leadDocumentos.mime,
    })
    .from(leadDocumentos)
    .where(
      and(
        eq(leadDocumentos.leadId, leadId),
        inArray(leadDocumentos.tipo, TIPOS_ANALISE),
        // Arquivo que a leitura não conseguiu abrir (senha, formato, tamanho)
        // derrubaria a de todos os outros, que vão juntos.
        sql`not exists (
          select 1 from ${interacoes} i
          where i.lead_id = ${leadDocumentos.leadId}
            and i.tipo::text = 'evento_sistema'
            and i.metadata ->> 'kind' = 'documento_lido'
            and i.metadata ->> 'doc_id' = ${leadDocumentos.id}::text
            and i.metadata ->> 'nao_lido' is not null
        )`,
      ),
    )
    .orderBy(
      sql`array_position(array[${sql.join(
        TIPOS_ANALISE.map((t) => sql`${t}`),
        sql`, `,
      )}]::text[], ${leadDocumentos.tipo}::text)`,
      asc(leadDocumentos.createdAt),
    )
    .limit(MAX_ARQUIVOS);
  if (!docs.length) return null;

  type Bloco = NonNullable<Awaited<ReturnType<typeof blocoMidiaParaIA>>>;
  let usados: (ExtracaoResultado["arquivos"][number] & { bloco: Bloco })[] = [];
  let bytes = 0;
  for (const d of docs) {
    const bloco = await blocoMidiaParaIA(d.storagePath, d.mime ?? "");
    if (!bloco) continue;
    const tam = bloco.source.type === "base64" ? bloco.source.data.length : 0;
    // Arquivo que não cabe não impede os menores que vêm depois.
    if (bytes + tam > MAX_BYTES_B64) {
      console.warn("[pre-analise] arquivo fora do teto:", d.tipo, d.id);
      continue;
    }
    bytes += tam;
    usados.push({ id: d.id, tipo: d.tipo, rotulo: d.rotulo, bloco });
  }
  if (!usados.length) return null;

  const pedir = () =>
    client().messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> },
      },
      system: instrucoes(lead.nome, lead.conjugeNome ?? null, lead.valorImovel ? lead.valorImovel / 100 : null),
      messages: [
        {
          role: "user",
          content: [
            ...usados.flatMap((u, n): Anthropic.ContentBlockParam[] => [
              { type: "text", text: `Arquivo ${n + 1} — tipo: ${u.tipo} (${u.rotulo})` },
              u.bloco,
            ]),
            { type: "text", text: "Extraia os dados conforme as regras." },
          ],
        },
      ],
    });
  let resp: Anthropic.Message;
  try {
    resp = await pedir();
  } catch (e) {
    // Um PDF que ninguém leu antes (anexado pela equipe) tem senha ou está
    // corrompido: segue com os que abrem.
    if (!motivoDoErro(e)) throw e;
    const abrem = [];
    for (const u of usados) if (await pdfAbre(u.bloco)) abrem.push(u);
    if (!abrem.length || abrem.length === usados.length) throw e;
    usados = abrem;
    resp = await pedir();
  }
  if (resp.stop_reason === "refusal" || resp.stop_reason === "max_tokens") {
    throw new Error(`pré-análise: extração interrompida (${resp.stop_reason})`);
  }
  const texto = resp.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const i = texto.indexOf("{");
  const j = texto.lastIndexOf("}");
  const dados = normalizar(JSON.parse(texto.slice(i, j + 1)) as Record<string, unknown>);
  return { dados, arquivos: usados.map(({ id, tipo, rotulo }) => ({ id, tipo, rotulo })), modelo: MODEL };
}
