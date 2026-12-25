import { describe, expect, it } from "vitest";

import {
  destinoDocumento,
  itensEssenciais,
  msgPedidoDocumentos,
  semAnuncioDaLista,
  statusEssenciais,
  type DocRecebido,
} from "@/lib/documentos/essenciais";

const solteiro = { estadoCivil: "Solteiro(a)", conjugeCompoeRenda: false };
const casado = { estadoCivil: "Casado(a)", conjugeCompoeRenda: false };
const compoe = { estadoCivil: "União Estável", conjugeCompoeRenda: true };
const hoje = new Date("2026-11-26T12:00:00-03:00");

describe("itensEssenciais (lista do owner, 26/11/2026)", () => {
  it("solteiro: matrícula, IPTU, RG/CNH, IR, extratos", () => {
    expect(itensEssenciais(solteiro).map((i) => i.key)).toEqual([
      "matricula",
      "iptu",
      "identidade",
      "irpf",
      "extratos_bancarios",
    ]);
  });

  it("casado: + RG/CNH do cônjuge", () => {
    expect(itensEssenciais(casado).map((i) => i.key)).toContain("conjuge_identidade");
    expect(itensEssenciais(casado).map((i) => i.key)).not.toContain("conjuge_irpf");
  });

  it("quem compõe renda: + IR e extratos dessa pessoa", () => {
    const keys = itensEssenciais(compoe).map((i) => i.key);
    expect(keys).toEqual(expect.arrayContaining(["conjuge_identidade", "conjuge_irpf", "conjuge_extratos"]));
  });

  it("nunca pede comprovante de residência, holerite ou certidão (fora do essencial)", () => {
    const keys = itensEssenciais(compoe).map((i) => i.key);
    expect(keys).not.toContain("comprovante_residencia");
    expect(keys).not.toContain("holerites");
    expect(keys).not.toContain("certidao_casamento");
  });
});

describe("statusEssenciais", () => {
  const base: DocRecebido[] = [
    { tipo: "iptu", rotulo: "IPTU (WhatsApp)" },
    { tipo: "identidade", rotulo: "Documento de identificação (WhatsApp)" },
    { tipo: "extratos_bancarios", rotulo: "Extratos bancários (WhatsApp)" },
  ];

  it("IR lido pela IA precisa da declaração E do recibo", () => {
    const so = statusEssenciais(solteiro, [...base, { tipo: "irpf", rotulo: "Imposto de Renda — declaração (WhatsApp)" }], { hoje });
    expect(so.find((i) => i.key === "irpf")).toMatchObject({ ok: false, pendencia: "falta o recibo de entrega" });
    const ambos = statusEssenciais(
      solteiro,
      [
        ...base,
        { tipo: "irpf", rotulo: "Imposto de Renda — declaração (WhatsApp)" },
        { tipo: "irpf", rotulo: "Imposto de Renda — recibo de entrega (WhatsApp)" },
      ],
      { hoje },
    );
    expect(ambos.find((i) => i.key === "irpf")!.ok).toBe(true);
  });

  it("IR enviado pelo portal (um item só) conta como completo", () => {
    const s = statusEssenciais(solteiro, [{ tipo: "irpf", rotulo: "Imposto de Renda — declaração e recibo" }], { hoje });
    expect(s.find((i) => i.key === "irpf")!.ok).toBe(true);
  });

  it("IR dispensado quando o cliente não declara", () => {
    const s = statusEssenciais(solteiro, base, { hoje, irDispensado: { titular: true } });
    expect(s.find((i) => i.key === "irpf")!.ok).toBe(true);
  });

  it("matrícula com mais de 30 dias não conta", () => {
    const velha = statusEssenciais(solteiro, [{ tipo: "matricula", rotulo: "Matrícula", emissao: "2026-09-01" }], { hoje });
    expect(velha.find((i) => i.key === "matricula")).toMatchObject({ ok: false });
    expect(velha.find((i) => i.key === "matricula")!.pendencia).toMatch(/30 dias/);
    const nova = statusEssenciais(solteiro, [{ tipo: "matricula", rotulo: "Matrícula", emissao: "2026-11-10" }], { hoje });
    expect(nova.find((i) => i.key === "matricula")!.ok).toBe(true);
  });

  it("matrícula em várias fotos: vale a data da página que tem data", () => {
    const fotos = (dataCertidao: string) => [
      { tipo: "matricula", rotulo: "Matrícula (WhatsApp)", emissao: null },
      { tipo: "matricula", rotulo: "Matrícula (WhatsApp)", emissao: null },
      { tipo: "matricula", rotulo: "Matrícula (WhatsApp)", emissao: dataCertidao },
    ];
    expect(statusEssenciais(solteiro, fotos("2026-08-01"), { hoje }).find((i) => i.key === "matricula")!.ok).toBe(false);
    expect(statusEssenciais(solteiro, fotos("2026-11-20"), { hoje }).find((i) => i.key === "matricula")!.ok).toBe(true);
  });

  it("arquivo ilegível não conta e vira pendência", () => {
    const s = statusEssenciais(solteiro, [{ tipo: "iptu", rotulo: "IPTU", legivel: false }], { hoje });
    expect(s.find((i) => i.key === "iptu")).toMatchObject({ ok: false, pendencia: "o arquivo enviado não ficou legível" });
  });

  it("tudo recebido = nada faltando", () => {
    const s = statusEssenciais(
      solteiro,
      [
        ...base,
        { tipo: "matricula", rotulo: "Matrícula", emissao: "2026-11-20" },
        { tipo: "irpf", rotulo: "Imposto de Renda — declaração e recibo" },
      ],
      { hoje },
    );
    expect(s.filter((i) => !i.ok)).toEqual([]);
  });
});

describe("destinoDocumento", () => {
  it("encaixa nas chaves do portal, separando titular e cônjuge", () => {
    expect(destinoDocumento("matricula", "titular")?.tipo).toBe("matricula");
    expect(destinoDocumento("identidade", "conjuge")?.tipo).toBe("conjuge_identidade");
    expect(destinoDocumento("identidade", "nao_identificado")?.tipo).toBe("identidade");
    expect(destinoDocumento("irpf_recibo", "titular")?.rotulo).toMatch(/recibo/);
    expect(destinoDocumento("extrato_bancario", "conjuge")?.tipo).toBe("conjuge_extratos");
    expect(destinoDocumento("outro", "titular")).toBeNull();
  });
});

describe("msgPedidoDocumentos", () => {
  it("lista só o que falta, com a pendência, e o portal como alternativa", () => {
    const faltando = statusEssenciais(solteiro, [{ tipo: "iptu", rotulo: "IPTU", legivel: false }], { hoje }).filter(
      (i) => !i.ok,
    );
    const m = msgPedidoDocumentos(faltando, "https://crm.credios.com.br/portal/abc");
    expect(m).toContain("Matrícula atualizada");
    expect(m).toContain("não ficou legível");
    expect(m).toContain("https://crm.credios.com.br/portal/abc");
    expect(msgPedidoDocumentos(faltando, null)).not.toContain("http");
    expect(m).toMatch(/todas as páginas/);
  });
});

describe("portal mostra o que chega pelo WhatsApp", () => {
  it("quem compõe renda: o portal tem IR e extratos do cônjuge (mesmas chaves da Heloísa)", async () => {
    const { buildChecklist } = await import("@/lib/portal/checklist");
    const keys = buildChecklist({
      estadoCivil: "Casado(a)",
      ocupacao: "CLT",
      tipoPessoa: "Pessoa Física",
      valorCreditoCentavos: 30_000_000,
      situacaoImovel: "Quitado",
      conjugeEmail: null,
      conjugeWhatsapp: null,
      conjugeCompoeRenda: true,
      conjugeOcupacao: "CLT",
    }).flatMap((s) => s.items.map((i) => i.key));
    for (const k of itensEssenciais(compoe).map((i) => i.key)) expect(keys).toContain(k);
  });
});

describe("matrícula sem a página final (caso de 26/11/2026)", () => {
  const m = (fecho: boolean | null) => ({ tipo: "matricula", rotulo: "Matrícula", fecho });
  const item = (docs: DocRecebido[]) => statusEssenciais(solteiro, docs, { hoje }).find((i) => i.key === "matricula")!;

  it("só páginas sem o fecho → pede o resto", () => {
    expect(item([m(false)])).toMatchObject({ ok: false });
    expect(item([m(false)]).pendencia).toMatch(/faltam páginas/);
  });

  it("chegou a página com o fecho → completa", () => {
    expect(item([m(false), m(true)]).ok).toBe(true);
  });

  it("arquivo do portal (não lido) continua valendo", () => {
    expect(item([m(null)]).ok).toBe(true);
  });
});

describe("semAnuncioDaLista (a lista saía com a introdução repetida)", () => {
  it("tira o anúncio e as instruções de envio", () => {
    expect(
      semAnuncioDaLista("Perfeito, Renan! Já te mostro o que falta enviar. Pode mandar por aqui mesmo, em foto nítida ou PDF."),
    ).toBe("Perfeito, Renan!");
  });

  it("mantém respostas e perguntas", () => {
    const t = "O consultor vai ver a taxa com você. Posso te mandar por aqui a lista?";
    expect(semAnuncioDaLista(t)).toBe(t);
  });

  it("só anúncio → vazio (quem chama põe a abertura curta)", () => {
    expect(semAnuncioDaLista("Já te mando a lista.")).toBe("");
  });
});
