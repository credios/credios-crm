import { describe, expect, it } from "vitest";

import { statusEssenciais } from "@/lib/documentos/essenciais";
import { CHAVES_CONHECIDAS, listaDocumentos, type PerfilDocs } from "@/lib/documentos/lista";
import { mimeAceito, tipoDoCaminho } from "@/lib/portal/arquivos";
import {
  avisoAoCliente,
  dadosDoItem,
  itemDoArquivo,
  montarPagina,
  opcaoValida,
  perguntasDaLista,
} from "@/lib/portal/checklist";

const casado: PerfilDocs = {
  estadoCivil: "Casado(a)",
  ocupacao: "Empresário",
  conjugeCompoeRenda: false,
  imovelTitular: "proprio",
};
const vazio: PerfilDocs = { estadoCivil: null, conjugeCompoeRenda: null };
const itens = (p: PerfilDocs, id: string) =>
  montarPagina(p, statusEssenciais(p, []))
    .find((b) => b.id === id)
    ?.grupos.flatMap((g) => g.itens) ?? [];

describe("página de documentos", () => {
  it("mostra tudo que a lista do cliente tem, uma vez só", () => {
    const naPagina = montarPagina(casado, []).flatMap((b) => b.grupos.flatMap((g) => g.itens.map((i) => i.key)));
    expect(new Set(naPagina).size).toBe(naPagina.length);
    for (const i of listaDocumentos(casado)) expect(naPagina).toContain(i.key);
    for (const k of naPagina) expect(CHAVES_CONHECIDAS.has(k), k).toBe(k !== "conjuge_contato");
  });

  it("certidão e comprovante de residência ficam em 'pode ficar para depois'", () => {
    const depois = itens(casado, "depois").map((i) => i.key);
    expect(depois).toEqual(expect.arrayContaining(["comprovante_residencia", "certidao_casamento", "declaracao_faturamento"]));
    expect(itens(casado, "inicial").map((i) => i.key)).not.toContain("certidao_casamento");
  });

  it("fotos: seção própria, até 10", () => {
    expect(itens(vazio, "fotos")).toMatchObject([{ key: "fotos_imovel", maxArquivos: 10 }]);
  });

  it("nada na página fala em obrigatório", () => {
    expect(JSON.stringify(montarPagina(casado, []))).not.toMatch(/obrigat/i);
  });

  it("os recados ao cliente existem para toda pendência da conferência", () => {
    const pendencias = statusEssenciais(casado, [
      { tipo: "iptu", rotulo: "IPTU", legivel: false },
      { tipo: "irpf", rotulo: "Imposto de Renda — declaração (WhatsApp)" },
      { tipo: "matricula", rotulo: "Matrícula", paginas: 1, paginasTotal: 3, continua: true },
    ]).flatMap((i) => (i.pendencia ? [i.pendencia] : []));
    expect(pendencias).toHaveLength(3);
    pendencias.push("parece ser outro documento: um RG ou CNH", "o arquivo enviado tem senha");
    expect(avisoAoCliente("parece ser outro documento: um RG ou CNH")).toContain("parece ser um RG ou CNH");
    for (const p of pendencias) expect(avisoAoCliente(p), p).toBeTruthy();
  });

  it("arquivo antigo cai no item certo; desconhecido vai para Outros", () => {
    expect(itemDoArquivo(casado, "matricula")).toBe("matricula");
    expect(itemDoArquivo(casado, "doc_socio_adm")).toBeNull();
    expect(dadosDoItem(casado, "doc_socio_adm")).toMatchObject({ rotulo: "Outro documento" });
  });
});

describe("perguntas que acertam a lista", () => {
  const faltando = (p: PerfilDocs) => perguntasDaLista(p).filter((q) => !q.valor).map((q) => q.campo);

  it("só pergunta o que não sabemos", () => {
    expect(faltando(vazio)).toEqual(["estadoCivil", "ocupacao", "imovelTitular"]);
    expect(faltando(casado)).toEqual([]);
  });

  it("cônjuge só entra para casado e união estável", () => {
    expect(perguntasDaLista({ ...vazio, estadoCivil: "Solteiro(a)" }).map((q) => q.campo)).not.toContain("conjugeCompoeRenda");
    expect(faltando({ ...vazio, estadoCivil: "União Estável", ocupacao: "CLT", imovelTitular: "proprio" })).toEqual(["conjugeCompoeRenda"]);
  });

  it("'Funcionário Público' e 'Outros' (gravados pelo site) contam como respondidos", () => {
    const ocupacao = (v: string) => perguntasDaLista({ ...vazio, ocupacao: v }).find((q) => q.campo === "ocupacao")!.valor;
    expect(ocupacao("Funcionário Público")).toBe("Servidor Público");
    expect(ocupacao("Outros")).toBe("outra");
  });

  it("divorciado com alguém somando renda ainda consegue corrigir a resposta", () => {
    const p: PerfilDocs = { estadoCivil: "Divorciado(a)", ocupacao: "CLT", conjugeCompoeRenda: true };
    const q = perguntasDaLista(p).find((x) => x.campo === "conjugeCompoeRenda");
    expect(q?.texto).toMatch(/Outra pessoa/);
    expect(perguntasDaLista({ ...p, conjugeCompoeRenda: false }).some((x) => x.campo === "conjugeCompoeRenda")).toBe(false);
  });

  it("não aceita resposta fora das opções", () => {
    expect(opcaoValida("estadoCivil", "Casado(a)")).toBe(true);
    expect(opcaoValida("estadoCivil", "<script>")).toBe(false);
    expect(opcaoValida("imovelTitular", "outra")).toBe(false);
  });
});

describe("arquivos", () => {
  const lead = "11111111-1111-4111-8111-111111111111";
  const doc = "22222222-2222-4222-8222-222222222222";

  it("aceita foto de iPhone sem tipo e recusa o que não abre", () => {
    expect(mimeAceito("IMG_1.HEIC", "")).toBe("image/heic");
    expect(mimeAceito("a.pdf", "application/octet-stream")).toBe("application/pdf");
    expect(mimeAceito("a.html", "text/html")).toBeNull();
    expect(mimeAceito("a.svg", "image/svg+xml")).toBeNull();
  });

  it("só registra caminho criado para o próprio lead", () => {
    expect(tipoDoCaminho(`${lead}/matricula/${doc}.pdf`, lead)).toBe("matricula");
    expect(tipoDoCaminho(`${doc}/matricula/${doc}.pdf`, lead)).toBeNull();
    expect(tipoDoCaminho(`${lead}/../x/${doc}.pdf`, lead)).toBeNull();
    expect(tipoDoCaminho(`${lead}/matricula/../${doc}.pdf`, lead)).toBeNull();
  });
});
