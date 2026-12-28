import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { parceiroInteracoes, parceiroSimulacoes, parceiroUsuarios, parceiros } from "../../../db/schema";
import type { IndicacaoInicial } from "@/components/portal-parceiro/indicacao-form";
import {
  CARENCIAS,
  type Carencia,
  type LimitesValor,
  type LinhaCondominio,
  prazoInicial,
  simularCondominio,
} from "@/lib/condominio/simulacao";
import {
  nomeArquivoSimulacaoCondominio,
  renderSimulacaoCondominioParceiroPdf,
} from "@/lib/condominio/simulacao-pdf";
import { dinheiro } from "@/lib/condominio/textos";
import { todayYmdBrt } from "@/lib/datetime/brt";
import { db } from "@/lib/db";
import { maskCnpj } from "@/lib/formatters/cpf-cnpj";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { PRODUTO_LABEL_CURTO, PRODUTOS_ATIVOS } from "@/lib/produtos";
import { gerarCodigoSimulacaoParceiro } from "@/lib/simulador/condominio";
import type { PrazoTaxa } from "@/lib/simulador/condominio-config";
import { condicoesCondominio, getSimulacaoCondominioConfig, getSimulacaoConfig } from "@/lib/simulador/config";
import { buildProposta, type PropostaFaixaResult } from "@/lib/simulador/faixa";
import type { Indexacao, SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import { nomeArquivoSimulacaoIndicativa, renderSimulacaoIndicativaPdf } from "@/lib/simulador/faixa-pdf";
import { somaDiasYmd } from "@/lib/simulador/fundo";
import type { SimulacaoCondominioInputPortal } from "@/lib/validators/simulacao-condominio";
import type { SimulacaoCgiInputPortal, SimulacaoParceiroInput } from "@/lib/validators/simulacao-parceiro";

import { CREDIOS } from "./contrato/modelo";
import type { ParceiroSessao } from "./sessao";

// Simulações que o parceiro gera no portal: condomínio com a conta do link do
// síndico, garantia de imóvel com a da proposta do CRM. Toda leitura filtra
// pelo parceiro_id da sessão. A linha congela condições e resultado
// (`parametros`): o PDF baixado de novo traz os mesmos números.

export type ProdutoSimulavel = (typeof PRODUTOS_ATIVOS)[number];

/** Simular pede só o produto habilitado; o contrato assinado é exigido no cadastro do cliente. */
export function produtosSimulaveis(sessao: Pick<ParceiroSessao, "produtosHabilitados">): ProdutoSimulavel[] {
  return PRODUTOS_ATIVOS.filter((p) => sessao.produtosHabilitados.includes(p));
}

export const podeSimular = (sessao: Pick<ParceiroSessao, "produtosHabilitados">): boolean =>
  produtosSimulaveis(sessao).length > 0;

/** Nome antigo, de quando só havia o simulador de condomínio. Use `podeSimular`. */
export const podeSimularCondominio = podeSimular;

/** Condições vigentes do simulador de condomínio: as mesmas com que abre o link do síndico. */
export async function condicoesDoSimulador() {
  const [{ prazos }, config] = await Promise.all([condicoesCondominio(), getSimulacaoCondominioConfig()]);
  const limites: LimitesValor = { minimo: config.valorMinimo, maximo: config.valorMaximo };
  return { condicoes: { prazos }, limites, validadeDias: config.validadeDias };
}

// ───────────────────────── o que fica gravado ─────────────────────────

type ParametrosCondominio = {
  prazos: PrazoTaxa[];
  validadeDias: number;
  validaAte: string;
  carencia: Carencia;
  /** Prazo em destaque. */
  meses: number;
  linhas: LinhaCondominio[];
};

type ParametrosCgi = {
  indexacao: Indexacao;
  config: SimulacaoFaixaConfig;
  resultado: PropostaFaixaResult;
};

/**
 * Leitura tolerante: até 28/12/2026 a linha guardava só prazos e validade, com a
 * primeira parcela em 30 dias. Sem os limites da configuração de hoje, para uma
 * simulação antiga não perder prazo.
 */
const parametrosCondominio = z.object({
  prazos: z.array(z.object({ meses: z.number().int().positive(), taxaAm: z.number().positive() })).min(1),
  validadeDias: z.number().int().positive(),
  validaAte: z.string().optional(),
  carencia: z.literal(CARENCIAS).default(30),
  meses: z.number().int().positive().optional(),
  linhas: z.array(z.custom<LinhaCondominio>()).min(1).optional(),
});

// ───────────────────────── gerar ─────────────────────────

export type CriarSimulacaoResultado =
  | { ok: true; id: string; codigo: string }
  | { ok: false; erro: string; campos?: Record<string, string> };

type NovaLinha = Omit<typeof parceiroSimulacoes.$inferInsert, "codigo" | "parceiroId" | "usuarioId">;
type Montagem = { ok: true; nome: string; linha: (codigo: string) => NovaLinha } | { ok: false; erro: string; campos: Record<string, string> };

async function montarCondominio(input: SimulacaoCondominioInputPortal): Promise<Montagem> {
  const { condicoes, limites, validadeDias } = await condicoesDoSimulador();
  const valor = input.valorCreditoCentavos / 100;
  if (valor < limites.minimo || valor > limites.maximo) {
    const erro = `Simule valores de ${dinheiro(limites.minimo)} a ${dinheiro(limites.maximo)}.`;
    return { ok: false, erro, campos: { valorCreditoCentavos: erro } };
  }
  // O admin mudou os prazos com a tela do parceiro aberta: outro prazo mudaria a proposta sem ele ver.
  if (!condicoes.prazos.some((p) => p.meses === input.meses)) {
    const erro = "Este prazo não está mais disponível. Recarregue a página e escolha outro.";
    return { ok: false, erro, campos: { meses: erro } };
  }
  const parametros: ParametrosCondominio = {
    prazos: condicoes.prazos,
    validadeDias,
    validaAte: somaDiasYmd(todayYmdBrt(), validadeDias),
    carencia: input.carencia,
    meses: input.meses,
    linhas: simularCondominio({ valor, carencia: input.carencia, unidades: input.numUnidades }, condicoes),
  };
  return {
    ok: true,
    nome: input.condominioNome,
    linha: () => ({
      produto: "CONDOMINIO",
      condominioNome: input.condominioNome,
      cnpj: input.cnpj,
      valorCreditoCentavos: input.valorCreditoCentavos,
      numUnidades: input.numUnidades,
      finalidade: input.finalidade,
      parametros,
    }),
  };
}

async function montarCgi(input: SimulacaoCgiInputPortal): Promise<Montagem> {
  const config = await getSimulacaoConfig();
  return {
    ok: true,
    nome: input.clienteNome,
    linha: (codigo) => {
      const resultado = buildProposta(
        {
          clientName: input.clienteNome,
          // O parceiro não informa o CPF para simular, e a página não o mostra.
          clientCPF: "",
          creditAmount: input.valorCreditoCentavos / 100,
          propertyValue: input.valorImovelCentavos / 100,
          indexation: input.indexacao,
        },
        config,
        { simulationId: codigo },
      );
      const parametros: ParametrosCgi = { indexacao: input.indexacao, config, resultado };
      return {
        produto: "CGI",
        clienteNome: input.clienteNome,
        tipoImovel: input.tipoImovel,
        valorImovelCentavos: input.valorImovelCentavos,
        valorCreditoCentavos: input.valorCreditoCentavos,
        parametros,
      };
    },
  };
}

export async function criarSimulacao(
  sessao: ParceiroSessao,
  input: SimulacaoParceiroInput,
): Promise<CriarSimulacaoResultado> {
  const m = input.produto === "CGI" ? await montarCgi(input) : await montarCondominio(input);
  if (!m.ok) return m;

  // Código aleatório com unicidade garantida pelo índice: tenta de novo na colisão.
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const codigo = gerarCodigoSimulacaoParceiro(input.produto === "CGI" ? "HE" : "CD");
    const [row] = await db
      .insert(parceiroSimulacoes)
      .values({ codigo, parceiroId: sessao.parceiroId, usuarioId: sessao.usuarioId, ...m.linha(codigo) })
      .onConflictDoNothing({ target: parceiroSimulacoes.codigo })
      .returning({ id: parceiroSimulacoes.id });
    if (!row) continue;

    // Sinal comercial na ficha do parceiro (Histórico). A simulação já existe:
    // falhar aqui não pode virar erro na tela, ou o parceiro geraria outra.
    try {
      await db.insert(parceiroInteracoes).values({
        parceiroId: sessao.parceiroId,
        autorId: null,
        tipo: "evento_sistema",
        conteudo: `${sessao.nome} gerou a simulação ${codigo} no portal (${PRODUTO_LABEL_CURTO[input.produto]}): ${m.nome}, ${formatBrlFromCents(input.valorCreditoCentavos)}.`,
        metadata: {
          kind: input.produto === "CGI" ? "simulacao_cgi" : "simulacao_condominio",
          simulacaoId: row.id,
          codigo,
        },
      });
    } catch (e) {
      console.error("[portal-parceiro] simulação sem registro no histórico:", e);
    }
    return { ok: true, id: row.id, codigo };
  }
  return { ok: false, erro: "Não foi possível gerar a simulação. Tente de novo." };
}

// ───────────────────────── ler (só do próprio parceiro) ─────────────────────────

type Dono = Pick<ParceiroSessao, "parceiroId" | "produtosHabilitados">;

export async function listarSimulacoes(dono: Dono, limite = 20) {
  const rows = await db
    .select({
      id: parceiroSimulacoes.id,
      codigo: parceiroSimulacoes.codigo,
      produto: parceiroSimulacoes.produto,
      condominioNome: parceiroSimulacoes.condominioNome,
      clienteNome: parceiroSimulacoes.clienteNome,
      valorCreditoCentavos: parceiroSimulacoes.valorCreditoCentavos,
      criadoEm: parceiroSimulacoes.criadoEm,
    })
    .from(parceiroSimulacoes)
    .where(
      and(
        eq(parceiroSimulacoes.parceiroId, dono.parceiroId),
        inArray(parceiroSimulacoes.produto, produtosSimulaveis(dono)),
      ),
    )
    .orderBy(desc(parceiroSimulacoes.criadoEm))
    .limit(limite);
  return rows.map(({ condominioNome, clienteNome, ...s }) => ({ ...s, nome: condominioNome ?? clienteNome ?? "Sem nome" }));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** PDF da própria simulação, com os números do dia em que foi gerada. Null = não existe para este parceiro. */
export async function pdfDaSimulacao(id: string, dono: Dono): Promise<{ bytes: Uint8Array; nome: string } | null> {
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select()
    .from(parceiroSimulacoes)
    .where(and(eq(parceiroSimulacoes.id, id), eq(parceiroSimulacoes.parceiroId, dono.parceiroId)))
    .limit(1);
  if (!row || !produtosSimulaveis(dono).some((p) => p === row.produto)) return null;

  const [parceiro] = await db
    .select({ nome: parceiros.nome, email: parceiros.email, whatsapp: parceiros.whatsapp })
    .from(parceiros)
    .where(eq(parceiros.id, dono.parceiroId))
    .limit(1);
  if (!parceiro) return null;

  if (row.produto === "CGI") {
    const { resultado } = row.parametros as ParametrosCgi;
    return {
      bytes: await renderSimulacaoIndicativaPdf(resultado, {
        titulo: `Apresentada por ${parceiro.nome}, em parceria com a Credios.`,
        alvos: [
          { texto: CREDIOS.emailParcerias, url: `mailto:${CREDIOS.emailParcerias}` },
          { texto: "credios.com.br", url: "https://credios.com.br" },
        ],
      }),
      nome: nomeArquivoSimulacaoIndicativa(resultado),
    };
  }

  const p = parametrosCondominio.safeParse(row.parametros);
  if (!p.success || !row.condominioNome || !row.cnpj) {
    console.error(`[portal-parceiro] simulação ${row.codigo} com parâmetros inválidos`);
    return null;
  }
  const { prazos, validadeDias, carencia } = p.data;
  const [usuario] = row.usuarioId
    ? await db
        .select({ nome: parceiroUsuarios.nome, email: parceiroUsuarios.email })
        .from(parceiroUsuarios)
        .where(eq(parceiroUsuarios.id, row.usuarioId))
        .limit(1)
    : [];
  const escolha = {
    valor: row.valorCreditoCentavos / 100,
    carencia,
    meses: prazoInicial({ prazos }, p.data.meses),
    unidades: row.numUnidades,
  };
  return {
    bytes: await renderSimulacaoCondominioParceiroPdf({
      codigo: row.codigo,
      condominio: { nome: row.condominioNome, cnpj: row.cnpj, finalidade: row.finalidade },
      escolha,
      linhas: p.data.linhas ?? simularCondominio(escolha, { prazos }),
      validaAte: p.data.validaAte ?? somaDiasYmd(todayYmdBrt(row.criadoEm), validadeDias),
      validadeDias,
      // O contato é o de hoje: quem trocou de telefone não quer o antigo no PDF.
      parceiro: {
        nome: parceiro.nome,
        responsavel: usuario?.nome ?? parceiro.nome,
        whatsapp: parceiro.whatsapp,
        email: usuario?.email ?? parceiro.email ?? CREDIOS.emailParcerias,
      },
    }),
    nome: nomeArquivoSimulacaoCondominio(row.condominioNome, escolha.meses),
  };
}

/** Preenche o cadastro do cliente a partir do código. Null = código inexistente ou de outro parceiro. */
export async function simulacaoParaIndicar(parceiroId: string, codigo: string): Promise<IndicacaoInicial | null> {
  const [s] = await db
    .select()
    .from(parceiroSimulacoes)
    .where(and(eq(parceiroSimulacoes.codigo, codigo), eq(parceiroSimulacoes.parceiroId, parceiroId)))
    .limit(1);
  if (!s) return null;
  const reais = (centavos: number | null) => (centavos ? String(Math.round(centavos / 100)) : "");
  const valorCredito = reais(s.valorCreditoCentavos);
  return s.produto === "CGI"
    ? {
        produto: "CGI",
        nome: s.clienteNome ?? "",
        valorCredito,
        tipoImovel: s.tipoImovel ?? "",
        valorImovel: reais(s.valorImovelCentavos),
      }
    : {
        produto: "CONDOMINIO",
        nome: s.condominioNome ?? "",
        documento: maskCnpj(s.cnpj ?? ""),
        valorCredito,
        numUnidades: s.numUnidades ? String(s.numUnidades) : "",
        finalidade: s.finalidade ?? "",
      };
}
