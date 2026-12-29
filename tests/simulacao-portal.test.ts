import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  parceiroInteracoes,
  parceiroSimulacoes,
  parceiroUsuarios,
  parceiros,
  simulacaoCondominioConfig,
  simulacaoConfig,
} from "../db/schema";
import { simularCondominio, TAXAS_PADRAO_CONDOMINIO } from "@/lib/condominio/simulacao";
import { DEPENDE, dinheiro, SEM_IOF, SUJEITA } from "@/lib/condominio/textos";
import { creditoMaximo, errosDaOperacao, TIPOS_IMOVEL_PARCEIRO } from "@/lib/portal-parceiro/prequal";
import { buildProposta } from "@/lib/simulador/faixa";
import { SIMULACAO_FAIXA_DEFAULTS } from "@/lib/simulador/faixa-config";
import { reais } from "@/lib/simulador/faixa-texto";

import { links, textoDaPagina } from "./apoio/pdf";

// Simuladores do portal do parceiro: os mesmos números do CRM, os mesmos juros
// do link do síndico, e cada um só vê o que gerou.

type Linha = Record<string, unknown>;
const tabelas = new Map<unknown, Linha[]>();
const filtros: SQL[] = [];
const gravados: { tabela: unknown; valores: Linha }[] = [];
const ID = "aaaaaaaa-0000-4000-8000-000000000001";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, revalidateTag: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => {
      let linhas: Linha[] = [];
      const q = {
        from: (t: unknown) => ((linhas = tabelas.get(t) ?? []), q),
        where: (w: SQL) => (filtros.push(w), q),
        orderBy: () => q,
        limit: () => q,
        then: (ok: (v: Linha[]) => unknown) => Promise.resolve(linhas).then(ok),
      };
      return q;
    },
    insert: (tabela: unknown) => ({
      values: (valores: Linha) => {
        gravados.push({ tabela, valores });
        const q = {
          onConflictDoNothing: () => q,
          returning: async () => [{ id: ID }],
          then: (ok: () => unknown) => Promise.resolve().then(ok),
        };
        return q;
      },
    }),
  },
}));
const sessaoAtual = vi.fn();
vi.mock("@/lib/portal-parceiro/sessao", () => ({ getParceiroSessao: sessaoAtual }));

const S = await import("@/lib/portal-parceiro/simulacoes");
const { condicoesCondominio, getSimulacaoConfig } = await import("@/lib/simulador/config");
const { linhasDe } = await import("@/components/leads/lead-condominio-link-dialog");
const { POST } = await import("@/app/api/portal-parceiro/simulacoes/route");
const { GET } = await import("@/app/api/portal-parceiro/simulacoes/[id]/pdf/route");

const sessao = {
  usuarioId: "u1",
  parceiroId: "p1",
  nome: "Ana Souza",
  email: "ana@exemplo.com.br",
  parceiroNome: "Souza Consultoria",
  produtosHabilitados: ["CGI", "CONDOMINIO"],
  produtosLiberados: [],
};
const condominio = {
  produto: "CONDOMINIO" as const,
  condominioNome: "Condomínio Jardim das Acácias",
  cnpj: "11222333000181",
  valorCreditoCentavos: 50_000_000,
  carencia: 60 as const,
  meses: 36,
  numUnidades: 80,
  finalidade: "Fachada e pintura" as const,
};
const cgi = {
  produto: "CGI" as const,
  clienteNome: "Marcos Lima",
  tipoImovel: "Apartamento",
  valorImovelCentavos: 90_000_000,
  valorCreditoCentavos: 30_000_000,
  indexacao: "pos" as const,
};

const gravada = () => gravados.find((g) => g.tabela === parceiroSimulacoes)!.valores;
/** Gera e deixa a linha no "banco", como o Postgres devolveria. */
async function gerar(input: typeof condominio | (Omit<typeof cgi, "indexacao"> & { indexacao: "pos" | "pre" })) {
  gravados.length = 0;
  const r = await S.criarSimulacao(sessao, input);
  if (!r.ok) throw new Error(r.erro);
  const row = { id: ID, criadoEm: new Date(), ...gravada(), parametros: JSON.parse(JSON.stringify(gravada().parametros)) };
  tabelas.set(parceiroSimulacoes, [row]);
  return row as typeof row & { codigo: string; parametros: Linha };
}
async function pdf(dono: Pick<typeof sessao, "parceiroId" | "produtosHabilitados"> = sessao) {
  const r = await S.pdfDaSimulacao(ID, dono);
  if (!r) return null;
  const paginas = (await PDFDocument.load(r.bytes)).getPages();
  return { nome: r.nome, links: paginas.flatMap(links), texto: paginas.map(textoDaPagina).join(" ") };
}
const pedido = (corpo: unknown) =>
  new Request("http://localhost/api/portal-parceiro/simulacoes", {
    method: "POST",
    body: JSON.stringify(corpo),
  }) as unknown as NextRequest;

beforeEach(() => {
  tabelas.clear();
  filtros.length = 0;
  gravados.length = 0;
  tabelas.set(parceiros, [{ nome: "Souza Consultoria", email: "contato@exemplo.com.br", whatsapp: "+5547999990000" }]);
  tabelas.set(parceiroUsuarios, [{ nome: "Ana Souza", email: "ana@exemplo.com.br" }]);
  sessaoAtual.mockResolvedValue(sessao);
});

describe("juros de condomínio: uma fonte para o link e o portal", () => {
  const mudar = (prazos: Linha[]) => tabelas.set(simulacaoCondominioConfig, [{ config: { prazos } }]);

  it("sem nada salvo, os dois usam a tabela de fábrica", async () => {
    expect(await condicoesCondominio()).toEqual({ prazos: TAXAS_PADRAO_CONDOMINIO });
    expect((await S.condicoesDoSimulador()).condicoes).toEqual({ prazos: TAXAS_PADRAO_CONDOMINIO });
  });

  it("mudar a configuração muda o formulário do link e o simulador", async () => {
    mudar([{ meses: 24, taxaAm: 2.1 }, { meses: 36, taxaAm: 1.9 }]);
    expect(linhasDe(null, await condicoesCondominio())).toEqual([
      { meses: 24, taxa: "2,10", oferecido: true },
      { meses: 36, taxa: "1,90", oferecido: true },
    ]);
    const { parametros } = await gerar(condominio);
    expect(parametros.prazos).toEqual([{ meses: 24, taxaAm: 2.1 }, { meses: 36, taxaAm: 1.9 }]);
  });

  it("link já gerado mantém as taxas e os prazos dele", async () => {
    mudar([{ meses: 24, taxaAm: 2.1 }, { meses: 36, taxaAm: 1.9 }]);
    const doLink = { prazos: [{ meses: 24, taxaAm: 2.7 }, { meses: 72, taxaAm: 2.3 }] };
    expect(linhasDe(doLink, await condicoesCondominio())).toEqual([
      { meses: 24, taxa: "2,70", oferecido: true },
      { meses: 36, taxa: "1,90", oferecido: false },
      { meses: 72, taxa: "2,30", oferecido: true },
    ]);
  });
});

describe("simulação de condomínio no portal", () => {
  it("mesma entrada, mesmo resultado do link, congelado com as condições", async () => {
    const { parametros, codigo } = await gerar(condominio);
    const esperado = simularCondominio({ valor: 500_000, carencia: 60, unidades: 80 }, await condicoesCondominio());
    expect(parametros.linhas).toEqual(JSON.parse(JSON.stringify(esperado)));
    expect(parametros).toMatchObject({ carencia: 60, meses: 36, validadeDias: 15 });
    expect(codigo).toMatch(/^CD-/);
  });

  it("valor fora da faixa da configuração ou prazo que saiu dela não gera", async () => {
    tabelas.set(simulacaoCondominioConfig, [
      { config: { prazos: [{ meses: 36, taxaAm: 2 }], valorMinimo: 100_000, valorMaximo: 400_000 } },
    ]);
    expect(await S.criarSimulacao(sessao, condominio)).toMatchObject({
      ok: false,
      campos: { valorCreditoCentavos: "Simule valores de R$ 100.000 a R$ 400.000." },
    });
    const r = await S.criarSimulacao(sessao, { ...condominio, valorCreditoCentavos: 20_000_000, meses: 60 });
    expect(r).toMatchObject({ ok: false, campos: { meses: expect.stringContaining("não está mais disponível") } });
    expect(gravados).toHaveLength(0);
  });

  it("PDF: os números congelados, mesmo depois de a configuração mudar, com o contato do parceiro", async () => {
    const { codigo, parametros } = await gerar(condominio);
    tabelas.set(simulacaoCondominioConfig, [{ config: { prazos: [{ meses: 36, taxaAm: 9 }] } }]);
    const { texto, nome, links: enderecos } = (await pdf())!;
    for (const l of parametros.linhas as ReturnType<typeof simularCondominio>) {
      expect(texto).toContain(l.parcela.toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
    }
    const l36 = (parametros.linhas as ReturnType<typeof simularCondominio>).find((l) => l.meses === 36)!;
    expect(texto).toContain(`36 parcelas de ${dinheiro(l36.parcela)}`);
    expect(texto).toContain(`Total de ${dinheiro(l36.total)}`);
    expect(texto).toContain("60 dias depois da liberação");
    expect(texto).toContain("(15 dias)");
    expect(texto).toContain(`Simulação ${codigo}`);
    expect(texto).toContain("Apresentada por Souza Consultoria, em parceria com a Credios.");
    expect(texto).toContain("Fale com Ana Souza.");
    for (const aviso of [SEM_IOF, SUJEITA, DEPENDE]) expect(texto).toContain(aviso);
    expect(enderecos).toEqual(["https://wa.me/5547999990000", "mailto:ana@exemplo.com.br"]);
    expect(nome).toBe("Simulacao_Credios_Condominio_Jardim_das_Acacias_36_meses.pdf");
  });

  it("nunca fala em quem financia", async () => {
    await gerar(condominio);
    expect((await pdf())!.texto).not.toMatch(
      /\bbancos?\b|financiador|\bfundos?\b(?! de reserva)|FIDC|Musashi|melhor proposta|isento|empréstimo|—/i,
    );
  });

  it("simulação antiga, só com prazos e validade, abre com a primeira parcela em 30 dias", async () => {
    tabelas.set(parceiroSimulacoes, [
      {
        id: ID,
        codigo: "CD-2026-000001",
        produto: "CONDOMINIO",
        usuarioId: null,
        condominioNome: "Edifício Solar",
        cnpj: "11222333000181",
        valorCreditoCentavos: 85_000_000,
        numUnidades: null,
        finalidade: null,
        // 120 meses não cabe mais na configuração, mas estava no PDF original.
        parametros: { prazos: [{ meses: 60, taxaAm: 2.5 }, { meses: 120, taxaAm: 2.5 }], validadeDias: 15 },
        criadoEm: new Date("2026-10-20T12:00:00Z"),
      },
    ]);
    const { texto } = (await pdf())!;
    expect(texto).toContain("60 parcelas de R$ 27.500,39");
    expect(texto).toContain("120 meses");
    expect(texto).toContain("Proposta válida até 04/11/2026 (15 dias)");
    expect(texto).toContain("Fale com Souza Consultoria.");
    expect(texto).not.toMatch(/undefined|null|NaN|unidade ao mês/);
  });
});

describe("simulação de garantia de imóvel no portal", () => {
  const entrada = { clientName: "Marcos Lima", clientCPF: "", creditAmount: 300_000, propertyValue: 900_000 };

  it.each(["pos", "pre"] as const)("mesma entrada, mesmo resultado da proposta do CRM (%s)", async (indexacao) => {
    const config = { ...SIMULACAO_FAIXA_DEFAULTS, pos: { taxaMinAm: 1.15, taxaMaxAm: 1.49 }, prazos: [120, 180, 240] };
    tabelas.set(simulacaoConfig, [{ config }]);
    const { codigo, parametros } = await gerar({ ...cgi, indexacao });
    const doCrm = buildProposta({ ...entrada, indexation: indexacao }, await getSimulacaoConfig(), { simulationId: codigo });
    expect(parametros.resultado).toEqual(doCrm);
    expect(doCrm.linhas).toHaveLength(3);
  });

  it("conferência: R$ 300 mil com imóvel de R$ 900 mil dá de R$ 3.875 a R$ 5.297 em 20 anos", async () => {
    const { parametros } = await gerar(cgi);
    const { parcelaDestaque, prazoDestaque } = parametros.resultado as ReturnType<typeof buildProposta>;
    expect([prazoDestaque, reais(parcelaDestaque.min), reais(parcelaDestaque.max)]).toEqual([240, "R$ 3.875", "R$ 5.297"]);
  });

  it("PDF: números congelados, contato da parceria e nada de CPF ou instituição", async () => {
    const { codigo } = await gerar(cgi);
    tabelas.set(simulacaoConfig, [{ config: { pos: { taxaMinAm: 5, taxaMaxAm: 6 } } }]);
    const { texto, links: enderecos } = (await pdf())!;
    expect(texto).toContain("Marcos Lima");
    expect(texto).toContain(codigo);
    expect(texto).toContain("3.875");
    expect(texto).toContain("5.297");
    expect(texto).toContain("a aprovação e a taxa final dependem da análise de crédito");
    expect(texto).toContain("Apresentada por Souza Consultoria, em parceria com a Credios.");
    expect(texto).not.toMatch(/CPF|\bbanco|institui|spread|undefined|null|NaN/i);
    expect(enderecos).toEqual(["mailto:parceiros@credios.com.br", "https://credios.com.br"]);
  });
});

describe("limite por tipo de imóvel", () => {
  it.each([
    ["Apartamento", 60, 54_000_000],
    ["Casa de condomínio", 60, 54_000_000],
    ["Casa de rua", 50, 45_000_000],
    ["Sala comercial", 50, 45_000_000],
    ["Terreno", 40, 36_000_000],
    ["Outro", 40, 36_000_000],
  ])("%s: até %i%%, e a mensagem diz o máximo", (tipoImovel, percentual, centavos) => {
    const valorImovelCentavos = 90_000_000;
    expect(creditoMaximo(tipoImovel, valorImovelCentavos)).toEqual({ percentual, centavos });
    expect(errosDaOperacao({ tipoImovel, valorImovelCentavos, valorCreditoCentavos: centavos })).toEqual({});
    const { valorCredito } = errosDaOperacao({ tipoImovel, valorImovelCentavos, valorCreditoCentavos: centavos + 100 });
    expect(valorCredito?.replace(/\s/g, " ")).toContain(`até ${percentual}% do valor. O máximo aqui é ${reais(centavos / 100)}.`);
  });

  it("nenhum tipo passa dos 60% da simulação do CRM, e o máximo não perde R$ 1 no arredondamento", () => {
    for (const t of TIPOS_IMOVEL_PARCEIRO.filter((x) => !x.foraDaPolitica)) {
      for (let v = 300_000; v < 400_000; v += 1_010) {
        const m = creditoMaximo(t.label, v * 100)!;
        expect(m.percentual).toBeLessThanOrEqual(60);
        expect(m.centavos).toBe(Math.floor((v * m.percentual) / 100) * 100);
      }
    }
  });

  it("sem rural, e com os mínimos e o máximo da política", () => {
    const op = { tipoImovel: "Apartamento", valorImovelCentavos: 90_000_000, valorCreditoCentavos: 30_000_000 };
    expect(errosDaOperacao({ ...op, tipoImovel: "Imóvel rural" })).toHaveProperty("tipoImovel");
    expect(errosDaOperacao({ ...op, valorImovelCentavos: 29_999_900 })).toHaveProperty("valorImovel");
    expect(errosDaOperacao({ ...op, valorImovelCentavos: 2_000_000_100 })).toHaveProperty("valorImovel");
    expect(errosDaOperacao({ ...op, valorCreditoCentavos: 7_499_900 })).toHaveProperty("valorCredito");
  });
});

describe("quem pode simular e quem vê", () => {
  it("basta o produto habilitado: sem contrato assinado também gera", async () => {
    const r = await POST(pedido(cgi));
    expect(r.status).toBe(201);
    expect((await r.json()).data).toEqual({ id: ID, codigo: gravada().codigo });
    expect(gravada()).toMatchObject({ parceiroId: "p1", usuarioId: "u1", produto: "CGI", clienteNome: "Marcos Lima" });
    expect(gravados.find((g) => g.tabela === parceiroInteracoes)?.valores).toMatchObject({
      tipo: "evento_sistema",
      metadata: { kind: "simulacao_cgi", simulacaoId: ID },
    });
  });

  it("produto não habilitado: 403 e nada gravado", async () => {
    sessaoAtual.mockResolvedValue({ ...sessao, produtosHabilitados: ["CONDOMINIO"] });
    expect((await POST(pedido(cgi))).status).toBe(403);
    expect(S.produtosSimulaveis({ produtosHabilitados: ["CONDOMINIO", "FINANCIAMENTO"] })).toEqual(["CONDOMINIO"]);
    expect(S.podeSimular({ produtosHabilitados: ["FINANCIAMENTO"] })).toBe(false);
    expect(gravados).toHaveLength(0);
  });

  it("dados errados: 400 com todos os campos de uma vez; sem sessão, 401", async () => {
    const r = await POST(pedido({ ...cgi, clienteNome: "", tipoImovel: "Casa de rua", valorCreditoCentavos: 60_000_000 }));
    expect(r.status).toBe(400);
    expect(Object.keys((await r.json()).campos).sort()).toEqual(["clienteNome", "valorCreditoCentavos"]);
    expect((await POST(pedido({ produto: "FINANCIAMENTO" }))).status).toBe(400);
    sessaoAtual.mockResolvedValue(null);
    expect((await POST(pedido(cgi))).status).toBe(401);
  });

  it("toda leitura leva o parceiro da sessão no filtro", async () => {
    await gerar(cgi);
    filtros.length = 0;
    await S.listarSimulacoes(sessao);
    await S.simulacaoParaIndicar("p1", "HE-2026-000001");
    await S.pdfDaSimulacao(ID, sessao);
    const doBanco = filtros.slice(0, 3).map((f) => new PgDialect().sqlToQuery(f));
    for (const { sql, params } of doBanco) {
      expect(sql).toContain('"parceiro_simulacoes"."parceiro_id" = ');
      expect(sql).not.toContain(" or ");
      expect(params).toContain("p1");
    }
  });

  it("sem linha para aquele parceiro, sem PDF nem preenchimento", async () => {
    expect(await S.pdfDaSimulacao(ID, sessao)).toBeNull();
    expect(await S.pdfDaSimulacao("CD-2026-000001", sessao)).toBeNull();
    expect(await S.simulacaoParaIndicar("p1", "CD-2026-000001")).toBeNull();
    const r = await GET(new Request("http://localhost/x") as unknown as NextRequest, { params: Promise.resolve({ id: ID }) });
    expect(r.status).toBe(404);
  });

  it("produto desabilitado depois: o PDF deixa de sair", async () => {
    await gerar(cgi);
    expect(await pdf({ ...sessao, produtosHabilitados: ["CONDOMINIO"] })).toBeNull();
  });
});

describe("cadastrar o cliente a partir da simulação", () => {
  it("garantia de imóvel: nome, imóvel e crédito já preenchidos, em reais inteiros", async () => {
    const { codigo } = await gerar(cgi);
    expect(await S.simulacaoParaIndicar("p1", codigo)).toEqual({
      produto: "CGI",
      nome: "Marcos Lima",
      valorCredito: "300000",
      tipoImovel: "Apartamento",
      valorImovel: "900000",
    });
  });

  it("condomínio: nome, CNPJ, crédito, unidades e finalidade", async () => {
    const { codigo } = await gerar(condominio);
    expect(await S.simulacaoParaIndicar("p1", codigo)).toEqual({
      produto: "CONDOMINIO",
      nome: "Condomínio Jardim das Acácias",
      documento: "11.222.333/0001-81",
      valorCredito: "500000",
      numUnidades: "80",
      finalidade: "Fachada e pintura",
    });
  });
});
