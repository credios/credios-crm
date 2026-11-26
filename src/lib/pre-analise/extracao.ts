import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { and, asc, eq, inArray } from "drizzle-orm";

import { leadDocumentos, leads } from "../../../db/schema";
import { db } from "@/lib/db";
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

const TIPOS_ANALISE = [
  "matricula",
  "iptu",
  "identidade",
  "conjuge_identidade",
  "irpf",
  "conjuge_irpf",
  "extratos_bancarios",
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
    media_entradas_mensal: num,
    sinais_aperto: { type: "array", items: str },
  }),
  renda_conjuge: obj({ renda_tributavel_anual: num, media_entradas_mensal: num }),
  inconsistencias: { type: "array", items: str },
});

function instrucoes(titular: string, conjuge: string | null, valorImovel: number | null): string {
  return `Você extrai dados de documentos de um cliente de crédito com garantia de imóvel, para a análise preliminar de um consultor. Só EXTRAIA — não avalie se o crédito deve ser aprovado.

Titular: "${titular}".${conjuge ? ` Cônjuge: "${conjuge}".` : ""}${valorImovel ? ` Valor do imóvel informado pelo cliente: R$ ${valorImovel.toLocaleString("pt-BR")}.` : ""}
Os arquivos vêm marcados com o tipo e muitas vezes são FOTOS de páginas avulsas (matrícula, IR e extratos em várias fotos): junte as páginas do mesmo documento.

Regras:
- Valores em reais (número, sem centavos de formatação). Datas no formato AAAA-MM-DD. Desconhecido: "" para texto, 0 para número, false para "lido".
- matricula.onus: cada registro (R.) ou averbação (Av.) que seja ônus ou restrição: alienação fiduciária, hipoteca, penhora, indisponibilidade, usufruto, cláusula de inalienabilidade/impenhorabilidade, ação judicial averbada, arrolamento (Receita). ativo=false se houver averbação posterior de cancelamento, baixa, quitação ou extinção daquele ônus. descricao: credor/processo e número do registro, curto.
- matricula.proprietarios: os proprietários ATUAIS (depois da última transmissão), com CPF/CNPJ.
- matricula.data_certidao: data em que a certidão foi emitida.
- ir_titular: da declaração mais recente do titular. renda_tributavel_anual = rendimentos tributáveis; rendimentos_isentos_anual = isentos e não tributáveis + tributação exclusiva; imovel_declarado = o imóvel da garantia aparece em Bens e Direitos; dividas_declaradas = total de Dívidas e Ônus Reais.
- extratos_titular: meses = quantos meses os extratos cobrem; media_entradas_mensal = média mensal de CRÉDITOS, sem contar transferência entre contas do próprio titular, resgate de aplicação e empréstimo recebido; sinais_aperto = fatos objetivos como uso recorrente de cheque especial/limite, saldo negativo frequente, devolução de cheque ou débito, empréstimos recorrentes (frases curtas).
- renda_conjuge: só de quem compõe renda (IR e extratos do cônjuge), mesmo critério.
- inconsistencias: divergências objetivas entre documentos (nome/CPF diferentes, endereço do IPTU diferente do da matrícula, documento vencido, imóvel ausente no IR quando deveria constar). Frases curtas. Não opine sobre crédito.`;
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
  d.inconsistencias = (d.inconsistencias ?? []).slice(0, 10);
  return d;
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
    .where(and(eq(leadDocumentos.leadId, leadId), inArray(leadDocumentos.tipo, TIPOS_ANALISE)))
    .orderBy(asc(leadDocumentos.tipo), asc(leadDocumentos.createdAt))
    .limit(MAX_ARQUIVOS);
  if (!docs.length) return null;

  const conteudo: Anthropic.ContentBlockParam[] = [];
  const usados: ExtracaoResultado["arquivos"] = [];
  let bytes = 0;
  for (const d of docs) {
    const bloco = await blocoMidiaParaIA(d.storagePath, d.mime ?? "");
    if (!bloco) continue;
    const tam = bloco.source.type === "base64" ? bloco.source.data.length : 0;
    if (bytes + tam > MAX_BYTES_B64) break;
    bytes += tam;
    conteudo.push({ type: "text", text: `Arquivo ${usados.length + 1} — tipo: ${d.tipo} (${d.rotulo})` }, bloco);
    usados.push({ id: d.id, tipo: d.tipo, rotulo: d.rotulo });
  }
  if (!usados.length) return null;
  conteudo.push({ type: "text", text: "Extraia os dados conforme as regras." });

  const resp = await client().messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> },
    },
    system: instrucoes(lead.nome, lead.conjugeNome ?? null, lead.valorImovel ? lead.valorImovel / 100 : null),
    messages: [{ role: "user", content: conteudo }],
  });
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
  return { dados, arquivos: usados, modelo: MODEL };
}
