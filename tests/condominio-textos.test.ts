import { describe, expect, it } from "vitest";

import { linhaEscolhida, TAXAS_PADRAO_CONDOMINIO } from "@/lib/condominio/simulacao";
import * as T from "@/lib/condominio/textos";

const escolha = { valor: 300_000, carencia: 60 as const, meses: 24, unidades: 80 };
const condicoes = { prazos: TAXAS_PADRAO_CONDOMINIO };
const linha = linhaEscolhida(escolha, condicoes);

/** Números e percentuais de um texto, para comparar canais. */
const semEspacoFixo = (s: string) => s.replace(/\u00a0/g, " ");

describe("textos do condomínio", () => {
  it("dinheiro e porcentagem em português", () => {
    expect(T.dinheiro(300_000)).toBe("R$ 300.000");
    expect(T.dinheiro(17_340.69)).toBe("R$ 17.340,69");
    expect(T.dinheiro(17_340.5)).toBe("R$ 17.340,50");
    expect(T.porcento(2.8)).toBe("2,80%");
    expect(T.dia("2027-02-26")).toBe("26/02/2027");
  });

  it("artigo certo conforme o nome", () => {
    expect(T.oCondominio("Condomínio Jardim das Flores")).toBe("o Condomínio Jardim das Flores");
    expect(T.doCondominio("Edifício Aurora")).toBe("do Edifício Aurora");
    expect(T.oCondominio("Ed. Aurora")).toBe("o Ed. Aurora");
    expect(T.doCondominio("Associação de Moradores do Vale")).toBe("da Associação de Moradores do Vale");
    expect(T.doCondominio("Edna Martins")).toBe("do condomínio Edna Martins");
    expect(T.oCondominio(" Solar das Palmeiras ")).toBe("o condomínio Solar das Palmeiras");
  });

  it("listas de documentos: 4 para aprovar, 2 para assinar", () => {
    expect(T.DOCS_APROVACAO.map((d) => d.id)).toEqual(["cnpj", "convencao", "balancetes", "extratos", "inadimplencia"]);
    expect(T.DOCS_ASSINATURA.map((d) => d.id)).toEqual(["ata_eleicao", "ata_credito"]);
    // Sem conta própria não há extrato: a página não promete um número fixo (owner, 28/12/2026).
    expect(T.PASSOS.aprovacao.apoio + T.ORDEM_DOS_DOCUMENTOS).not.toMatch(/[45] documentos/);
    const extratos = T.DOCS_APROVACAO.find((d) => d.id === "extratos")!;
    expect(extratos.nome).toContain("se houver conta própria");
    expect(extratos.detalhe).toContain("bastam os balancetes");
    expect(T.PASSOS.assinatura.apoio).toContain(String(T.DOCS_ASSINATURA.length));
  });

  it("WhatsApp, resumo e ata trazem os mesmos números", () => {
    const parcela = T.dinheiro(linha.parcela);
    const wa = T.textoWhatsApp({ nome: "Edifício Aurora", escolha, linha, validaAte: "2027-02-26", url: "https://x/y" });
    const ata = T.textoDaAta({ nome: "Edifício Aurora", cnpj: "11222333000181", finalidade: "Fachada e pintura", escolha, linha }).join("\n");
    for (const t of [wa, ata]) {
      expect(t).toContain(parcela);
      expect(t).toContain("R$ 300.000");
    }
    expect(wa).toContain(`Total das parcelas: *${T.dinheiro(linha.total)}*`);
    expect(wa).toContain("válida até 26/02/2027");
    expect(wa).toContain("60 dias depois da liberação");
    expect(wa).toContain(T.resumo(escolha, linha).find((i) => i.id === "cet")!.valor);
    expect(ata).toContain("(trezentos mil reais)");
    expect(ata).toContain("CNPJ 11.222.333/0001-81");
    expect(ata).toContain("para obra de fachada e pintura, mediante cessão de cotas condominiais");
    expect(ata.split(/\s+/).length).toBeLessThan(140);
  });

  it("valor por unidade só entra na mensagem quando o síndico pede", () => {
    const mensagem = (unidades: number | null) => {
      const e = { ...escolha, unidades };
      return T.textoWhatsApp({ nome: "Aurora", escolha: e, linha: linhaEscolhida(e, condicoes), validaAte: "2027-02-26", url: "u" });
    };
    expect(mensagem(null)).not.toMatch(/unidade/);
    expect(mensagem(80)).toMatch(/por unidade ao mês/);
  });

  it("ata sem CNPJ ou finalidade deixa a lacuna para preencher", () => {
    const [p] = T.textoDaAta({ nome: "Aurora", cnpj: null, finalidade: "Outro", escolha, linha });
    expect(p).toContain("CNPJ __________, contrate");
    expect(p).toContain("para __________, mediante");
  });

  it("sem IOF: explica o motivo, sem dizer que é isento nem que é empréstimo", () => {
    expect(T.SEM_IOF).toContain("antecipação de receita condominial");
    expect(T.SEM_IOF).not.toMatch(/isent|empr[ée]stimo/i);
    expect(T.resumo(escolha, linha).find((i) => i.id === "iof")!.valor).toBe("Não há");
  });

  it("nunca cita quem financia, banco, melhor proposta nem promete aprovação", () => {
    const tudo = JSON.stringify([
      T.DOCS_APROVACAO, T.DOCS_ASSINATURA, T.PASSOS, T.DEPENDE, T.APOIO_DA_ATA, T.SUJEITA, T.SOBRE_A_CESSAO, T.ORDEM_DOS_DOCUMENTOS, T.SOBRE_A_ASSEMBLEIA, T.SOBRE_O_CET, T.PAUTA_DA_ATA,
      T.SEM_IOF, T.resumo(escolha, linha), T.validade("2027-02-26", 60),
      T.textoWhatsApp({ nome: "Aurora", escolha, linha, validaAte: "2027-02-26", url: "u" }),
      T.textoDaAta({ nome: "Aurora", cnpj: null, finalidade: null, escolha, linha }),
    ]);
    // "Extratos bancários" é o documento; nenhum outro uso de banco.
    expect(semEspacoFixo(tudo).replace("Extratos bancários", "")).not.toMatch(
      /musashi|fidc|\bfundos?\b|financiador|\bbancos?\b|melhor (proposta|taxa)|garantid|sem risco|isent/i,
    );
  });
});
