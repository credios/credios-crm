import { describe, expect, it } from "vitest";

import {
  exemplosDaRegra,
  passosDoParceiro,
  proximoPasso,
  type SituacaoDoParceiro,
} from "@/app/portal-parceiro/(area)/boas-vindas/conteudo";
import { TABELA_VIGENTE } from "@/lib/parceiros/comissao-regras";

const NOVO: SituacaoDoParceiro = {
  contratoAssinado: false,
  aguardandoCredios: false,
  temPix: false,
  pj: false,
  jaSimulou: false,
  jaIndicou: false,
};
const passos = (s: Partial<SituacaoDoParceiro> = {}) => passosDoParceiro({ ...NOVO, ...s });
const passo = (s: Partial<SituacaoDoParceiro>, id: string) => passos(s).find((p) => p.id === id)!;

describe("próximos passos das boas-vindas", () => {
  it("recém-chegado: assinar primeiro, e cadastrar cliente só depois do contrato", () => {
    const p = passos();
    expect(p.map((x) => x.id)).toEqual(["contrato", "pix", "simular", "cliente"]);
    expect(p.every((x) => !x.feito)).toBe(true);
    expect(proximoPasso(p)?.id).toBe("contrato");
    expect(p.filter((x) => x.bloqueado).map((x) => x.id)).toEqual(["cliente"]);
    expect(passo({}, "cliente").descricao).toMatch(/assinar o contrato/);
  });

  it("assinou: o próximo é o PIX, e cadastrar cliente destrava", () => {
    const p = passos({ contratoAssinado: true });
    expect(proximoPasso(p)?.id).toBe("pix");
    expect(p.some((x) => x.bloqueado)).toBe(false);
  });

  it("assinou e falta a Credios: diz isso, sem pedir para assinar de novo", () => {
    const c = passo({ contratoAssinado: true, aguardandoCredios: true }, "contrato");
    expect(c.feito).toBe(true);
    expect(c.descricao).toMatch(/A Credios assina em seguida/);
  });

  it("cada passo segue o próprio dado, em qualquer ordem", () => {
    expect(proximoPasso(passos({ contratoAssinado: true, temPix: true }))?.id).toBe("simular");
    expect(proximoPasso(passos({ contratoAssinado: true, temPix: true, jaSimulou: true }))?.id).toBe("cliente");
    expect(passo({ jaSimulou: true }, "simular").feito).toBe(true);
    // Já indicou antes (parceiro migrado): leva à lista, mesmo sem contrato em vigor.
    expect(passo({ jaIndicou: true }, "cliente")).toMatchObject({
      feito: true,
      bloqueado: false,
      href: "/portal-parceiro/clientes",
    });
  });

  it("tudo feito: não sobra próximo passo", () => {
    expect(
      proximoPasso(passos({ contratoAssinado: true, temPix: true, jaSimulou: true, jaIndicou: true })),
    ).toBeNull();
  });

  it("textos sem travessão e links só do portal", () => {
    for (const p of [...passos(), ...passos({ contratoAssinado: true, temPix: true, jaIndicou: true })]) {
      expect(`${p.titulo} ${p.descricao} ${p.acao}`).not.toMatch(/[—–]/);
      expect(p.href).toMatch(/^\/portal-parceiro\//);
    }
  });
});

describe("exemplos de remuneração", () => {
  it("tabela por faixa: um exemplo de cada lado do limite, sobre o valor inteiro", () => {
    expect(exemplosDaRegra("CGI", TABELA_VIGENTE.CGI)).toEqual([
      { baseCentavos: 80_000_000, pct: "1,5%", valorCentavos: 1_200_000 },
      { baseCentavos: 120_000_000, pct: "2%", valorCentavos: 2_400_000 },
    ]);
  });

  it("percentual fixo: um exemplo só, com o número do contrato", () => {
    expect(exemplosDaRegra("CONDOMINIO", TABELA_VIGENTE.CONDOMINIO)).toEqual([
      { baseCentavos: 30_000_000, pct: "3,5%", valorCentavos: 1_050_000 },
    ]);
    expect(exemplosDaRegra("CGI", { tipo: "fixa", bps: 300 })).toEqual([
      { baseCentavos: 80_000_000, pct: "3%", valorCentavos: 2_400_000 },
    ]);
  });
});
