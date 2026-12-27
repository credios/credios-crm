import { describe, expect, it } from "vitest";

import {
  destinoDocumento,
  documentoTrocado,
  msgLinkDocumentos,
  msgListaWhatsApp,
  semAnuncioDaLista,
  separarPergunta,
  statusEssenciais,
  type DocRecebido,
} from "@/lib/documentos/essenciais";
import type { PerfilDocs } from "@/lib/documentos/lista";

const solteiro: PerfilDocs = { estadoCivil: "Solteiro(a)", conjugeCompoeRenda: false };
const casado: PerfilDocs = { estadoCivil: "Casado(a)", conjugeCompoeRenda: false };
const item = (docs: DocRecebido[], key: string, opts = {}, perfil = solteiro) =>
  statusEssenciais(perfil, docs, opts).find((i) => i.key === key)!;

describe("statusEssenciais", () => {
  it("IR lido pela IA precisa da declaração E do recibo", () => {
    const declaracao = { tipo: "irpf", rotulo: "Imposto de Renda — declaração (WhatsApp)" };
    const recibo = { tipo: "irpf", rotulo: "Imposto de Renda — recibo de entrega (WhatsApp)" };
    expect(item([declaracao], "irpf")).toMatchObject({ ok: false });
    expect(item([declaracao], "irpf").pendencia).toMatch(/recibo/);
    expect(item([declaracao, recibo], "irpf").ok).toBe(true);
  });

  it("IR enviado pela página (um arquivo só) conta como completo", () => {
    expect(item([{ tipo: "irpf", rotulo: "Imposto de Renda — declaração e recibo" }], "irpf").ok).toBe(true);
  });

  it("IR dispensado quando o cliente não declara", () => {
    expect(item([], "irpf", { irDispensado: { titular: true } }).ok).toBe(true);
  });

  it("matrícula antiga ou sem data serve (owner, 24/12/2026)", () => {
    // A data nem entra na conferência: só páginas faltando e leitura ruim contam.
    expect(item([{ tipo: "matricula", rotulo: "Matrícula", tipoLido: "matricula", legivel: true }], "matricula").ok).toBe(true);
  });

  it("arquivo ilegível não conta e vira pendência", () => {
    const i = item([{ tipo: "iptu", rotulo: "IPTU", legivel: false }], "iptu");
    expect(i.ok).toBe(false);
    expect(i.pendencia).toBeTruthy();
  });

  it("arquivo com senha ou que não abre não conta e vira pendência", () => {
    const senha = item([{ tipo: "iptu", rotulo: "IPTU", legivel: false, comSenha: true }], "iptu");
    expect(senha).toMatchObject({ ok: false });
    expect(senha.pendencia).toMatch(/senha/);
  });

  it("documento trocado (CNH no lugar da matrícula) não completa o item", () => {
    const trocado = documentoTrocado("matricula", "identidade");
    expect(trocado).toBe("um RG ou CNH");
    const m = item([{ tipo: "matricula", rotulo: "Matrícula", outroDocumento: trocado }], "matricula");
    expect(m).toMatchObject({ ok: false });
    expect(m.pendencia).toContain("parece ser outro documento: um RG ou CNH");
    // O que a leitura não sabe dizer não acusa o cliente.
    expect(documentoTrocado("matricula", null)).toBeNull();
    expect(documentoTrocado("matricula", "matricula")).toBeNull();
  });

  it("tudo recebido = nada faltando", () => {
    const docs = ["matricula", "iptu", "identidade", "irpf", "extratos_bancarios"].map((tipo) => ({ tipo, rotulo: tipo }));
    expect(statusEssenciais(solteiro, docs).filter((i) => !i.ok)).toEqual([]);
    expect(statusEssenciais(casado, docs).filter((i) => !i.ok).map((i) => i.key)).toEqual(["conjuge_identidade"]);
  });
});

describe("destinoDocumento", () => {
  it("encaixa nas chaves da página, separando titular e cônjuge", () => {
    expect(destinoDocumento("matricula", "titular", solteiro)?.tipo).toBe("matricula");
    expect(destinoDocumento("identidade", "conjuge", casado)?.tipo).toBe("conjuge_identidade");
    expect(destinoDocumento("identidade", "nao_identificado", solteiro)?.tipo).toBe("identidade");
    expect(destinoDocumento("irpf_recibo", "titular", solteiro)?.rotulo).toMatch(/recibo/);
    expect(destinoDocumento("extrato_bancario", "conjuge", casado)?.tipo).toBe("conjuge_extratos");
    expect(destinoDocumento("outro", "titular", solteiro)).toBeNull();
  });
});

describe("pedido de documentos", () => {
  const url = "https://crm.credios.com.br/portal/abc";

  it("o pedido normal é o link, sem despejar a lista na conversa", () => {
    const m = msgLinkDocumentos(statusEssenciais(solteiro, []), url);
    expect(m).toContain(url);
    expect(m.split("\n").filter((l) => /^[-•\d]/.test(l.trim())).length).toBe(0);
  });

  it("no atendimento por IA, o link pede só a identidade para começar", () => {
    const url = "https://crm.exemplo/portal/abc";
    const nada = msgLinkDocumentos(statusEssenciais(solteiro, []), url, true);
    expect(nada).toMatch(/basta uma foto do seu RG ou da CNH/);
    expect(nada).toMatch(/outro banco também servem/);
    expect(nada).toMatch(/acompanha o andamento/);
    const comRg = msgLinkDocumentos(statusEssenciais(solteiro, [{ tipo: "identidade", legivel: true } as never]), url, true);
    expect(comRg).not.toMatch(/RG/);
    expect(nada).toMatch(/Depois, sem pressa e um de cada vez: .*extratos/);
  });
  it("no atendimento por IA, a lista na conversa também vai por partes, do mais fácil", () => {
    const m = msgListaWhatsApp(statusEssenciais(solteiro, []), true);
    expect(m).toMatch(/basta uma foto do seu RG ou da CNH/);
    expect(m.indexOf("Matrícula")).toBeGreaterThan(m.indexOf("extratos"));
    expect(m).toMatch(/declaração e recibo/);
    const comRg = msgListaWhatsApp(statusEssenciais(solteiro, [{ tipo: "identidade", legivel: true } as never]), true);
    expect(comRg).toMatch(/O próximo pode ser/);
  });
  it("IR dispensado não conta como recebido", () => {
    const s = statusEssenciais(solteiro, [], { irDispensado: { titular: true } });
    expect(s.find((i) => i.key === "irpf")).toMatchObject({ ok: true, dispensado: true });
    expect(msgLinkDocumentos(s, url)).not.toMatch(/já chegou/);
    expect(msgListaWhatsApp(s)).toMatch(/são estes/);
  });
  it("escritura no lugar da matrícula é apontada", () => {
    expect(documentoTrocado("matricula", "escritura")).toBe("a escritura do imóvel");
  });
  it("quem prefere o WhatsApp recebe só a lista inicial, sem certidão nem comprovante de residência", () => {
    const m = msgListaWhatsApp(statusEssenciais(casado, []));
    expect(m).toMatch(/matr[íi]cula/i);
    expect(m).toMatch(/c[ôo]njuge/i);
    expect(m).not.toMatch(/certid[ãa]o de casamento|comprovante de resid/i);
    expect(m).not.toContain("http");
  });
});

describe("páginas da matrícula", () => {
  it("só pede quando a leitura achou página faltando", () => {
    expect(item([{ tipo: "matricula", rotulo: "Matrícula" }], "matricula").ok).toBe(true);
    const falta = item([{ tipo: "matricula", rotulo: "Matrícula", paginas: 2, paginasTotal: 4, continua: true }], "matricula");
    expect(falta.pendencia).toMatch(/^parece que falta/);
  });
});

describe("semAnuncioDaLista (a lista saía com a introdução repetida)", () => {
  it("tira o anúncio e as instruções de envio", () => {
    expect(
      semAnuncioDaLista("Perfeito, Renan! Já te mostro o que falta enviar. Pode mandar por aqui mesmo, em foto nítida ou PDF."),
    ).toBe("Perfeito, Renan!");
    expect(semAnuncioDaLista("Tudo bem, com calma. Dá para enviar aos poucos, sem pressa.")).toBe("Tudo bem, com calma.");
    expect(semAnuncioDaLista("Certo, Teresa. Pode começar só pelo RG ou CNH.")).toBe("Certo, Teresa.");
    // resposta a "quais documentos da minha mãe?": não é anúncio
    const mae = "Da sua mãe, para começar, é só o RG ou a CNH.";
    expect(semAnuncioDaLista(mae)).toBe(mae);
  });

  it("mantém respostas e perguntas", () => {
    const t = "O consultor vai ver a taxa com você. Posso te mandar por aqui a lista?";
    expect(semAnuncioDaLista(t)).toBe(t);
  });

  it("só anúncio → vazio (quem chama põe a abertura curta)", () => {
    expect(semAnuncioDaLista("Já te mando a lista.")).toBe("");
  });
});

describe("separarPergunta (a pergunta dela ia para antes do link e sumia)", () => {
  it("tira a última pergunta do corpo", () => {
    expect(separarPergunta("Servem os mesmos arquivos, sim. E me conta: para que você pretende usar o crédito?")).toEqual({
      corpo: "Servem os mesmos arquivos, sim.",
      pergunta: "E me conta: para que você pretende usar o crédito?",
    });
  });
  it("valor com ponto não quebra a frase; sem pergunta, nada muda", () => {
    expect(separarPergunta("Anotei. A parcela de R$ 4.817 cabe no seu orçamento?").pergunta).toBe("A parcela de R$ 4.817 cabe no seu orçamento?");
    expect(separarPergunta("Pode sim, sem compromisso.")).toEqual({ corpo: "Pode sim, sem compromisso.", pergunta: "" });
    expect(separarPergunta("A casa está no seu nome?")).toEqual({ corpo: "", pergunta: "A casa está no seu nome?" });
  });
  it("no pedido com link, a pergunta fecha a mensagem", () => {
    const m = msgLinkDocumentos([{ key: "identidade", rotulo: "Seu RG ou CNH", ok: false, pendencia: null }] as never, "https://x/portal/t", true, "A casa está no seu nome?");
    expect(m.endsWith("A casa está no seu nome?")).toBe(true);
    expect(m).not.toContain("Qualquer dúvida");
  });
});
