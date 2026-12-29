import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));

import { contatoDitoPeloCliente, lerCelular, lerEmail, mascararCelular, mascararEmail } from "@/lib/documentos/contato";
import {
  msgDocumentosDoConsultor,
  msgLinkDocumentos,
  msgListaWhatsApp,
  statusEssenciais,
  textoListaParaCopiar,
  type DocRecebido,
} from "@/lib/documentos/essenciais";
import type { PerfilDocs } from "@/lib/documentos/lista";
import { retrato } from "@/lib/piloto/conferencia";
import { msgConferencia, msgDocumentosCompletos, resumoFaltando } from "@/lib/piloto/mensagens";
import { montarPagina } from "@/lib/portal/checklist";
import { problemaNoTexto } from "@/lib/whatsapp/assistente/regras";
import { prometeContato, semPromessaDeContato } from "@/lib/whatsapp/guardas";

const casado: PerfilDocs = { estadoCivil: "Casado(a)", ocupacao: "Empresário", conjugeCompoeRenda: false };
const solteiro: PerfilDocs = { estadoCivil: "Solteiro(a)", ocupacao: "Empresário", conjugeCompoeRenda: false };
const contato = (p: PerfilDocs) => statusEssenciais(p, []).find((i) => i.key === "conjuge_contato");
const comTudo = (p: PerfilDocs): DocRecebido[] =>
  statusEssenciais(p, [])
    .filter((i) => !i.dado)
    .map((i) => ({ tipo: i.key, rotulo: i.rotulo }));
const SOSSEGO = "nem a Credios nem os bancos ligam ou escrevem para o seu cônjuge";

describe("na lista", () => {
  it("entra para quem tem cônjuge ou soma a renda de alguém, e só para eles", () => {
    expect(contato(casado)?.rotulo).toBe("Telefone e e-mail do cônjuge");
    expect(contato({ ...casado, estadoCivil: "União Estável" })).toBeTruthy();
    expect(contato(solteiro)).toBeUndefined();
    const soma = contato({ ...solteiro, conjugeCompoeRenda: true });
    expect(soma?.rotulo).toBe("Telefone e e-mail de quem soma a renda com você");
    expect(soma?.sossego).toMatch(/para essa pessoa$/);
    expect(contato({ ...casado, tipoPessoa: "Pessoa Jurídica" })?.sossego).toMatch(/para o cônjuge do sócio$/);
  });

  it("fica pronto só com os dois, e diz qual falta", () => {
    expect(contato(casado)).toMatchObject({ ok: false, pendencia: null });
    expect(contato({ ...casado, conjugeWhatsapp: "+5547999990000" })).toMatchObject({ ok: false, pendencia: "falta o e-mail" });
    expect(contato({ ...casado, conjugeEmail: "ana@exemplo.com" })).toMatchObject({ ok: false, pendencia: "falta o telefone" });
    expect(contato({ ...casado, conjugeWhatsapp: "+5547999990000", conjugeEmail: "ana@exemplo.com" })?.ok).toBe(true);
  });

  it("na página, o contato que já temos sai mascarado", () => {
    const pagina = JSON.stringify(
      montarPagina({ ...casado, conjugeWhatsapp: "+5547999991234", conjugeEmail: "ana.souza@exemplo.com" }, []),
    );
    expect(pagina).toContain("(47) •••••-1234");
    expect(pagina).toContain("an•••@exemplo.com");
    expect(pagina).not.toMatch(/99999|souza/);
    expect(pagina).toContain(SOSSEGO);
  });
});

describe("ninguém procura o cônjuge: dito sempre que o contato é solicitado (owner, 29/12/2026)", () => {
  const nada = statusEssenciais(casado, []);
  const soContato = statusEssenciais(casado, comTudo(casado));
  const url = "https://x/portal/a";
  const textos: Record<string, string> = {
    link: msgLinkDocumentos(nada, url, true),
    lista: msgListaWhatsApp(nada),
    "lista por partes": msgListaWhatsApp(nada, true),
    "lista, só o contato": msgListaWhatsApp(soContato, true),
    "do consultor": msgDocumentosDoConsultor(nada, url),
    "do consultor, só o contato": msgDocumentosDoConsultor(soContato, null),
    copiada: textoListaParaCopiar(casado, nada, [])!,
    "copiada, só o contato": textoListaParaCopiar(casado, soContato, comTudo(casado).map((d) => d.tipo))!,
    conferência: msgConferencia({ nome: "Ana", itens: nada, temLink: true }),
    completos: msgDocumentosCompletos({
      nome: "Ana",
      quem: "o Gabriel",
      url,
      dentroDoHorario: true,
      contatoFalta: contato(casado),
    }),
  };
  for (const [nome, texto] of Object.entries(textos)) {
    it(nome, () => {
      expect(texto).toMatch(/telefone e o? ?e-mail/i);
      expect(texto.split(SOSSEGO)).toHaveLength(2);
      expect(texto).not.toMatch(/pedido|obrigat|\n{3}/i);
    });
  }

  it("quem não tem cônjuge, ou já informou, não lê o aviso", () => {
    const pronto = { ...casado, conjugeWhatsapp: "+5547999990000", conjugeEmail: "ana@exemplo.com" };
    for (const p of [solteiro, pronto]) {
      expect(msgLinkDocumentos(statusEssenciais(p, []), url, true)).not.toMatch(/nem a Credios/);
      expect(textoListaParaCopiar(p, statusEssenciais(p, []), [])).not.toMatch(/nem a Credios/);
    }
  });

  it("no lembrete, em uma linha", () => {
    expect(resumoFaltando([contato(casado)!])).toBe(
      "telefone e e-mail do cônjuge (só para o cadastro, ninguém entra em contato)",
    );
  });

  it("as travas dos robôs deixam o aviso passar, e continuam barrando promessa", () => {
    const livres = { nossos: [], reais: [], percentuais: [] };
    for (const t of [
      "É só para o cadastro, ninguém entra em contato com ela.",
      "O banco não vai entrar em contato com a sua esposa, nem por telefone nem por e-mail.",
      "Nem a Credios nem os bancos vão ligar para o seu marido.",
      "Não vou ligar nem mandar mensagem para ela.",
    ]) {
      expect(prometeContato(t), t).toBe(false);
      expect(semPromessaDeContato(t)).toBe(t);
      expect(problemaNoTexto(t, livres), t).toBeNull();
    }
    for (const t of [
      "Não se preocupe, o consultor vai entrar em contato hoje.",
      "O Gabriel entra em contato amanhã.",
      "Se você não responder, o consultor vai ligar.",
      "Nem precisa esperar, ele vai te ligar.",
    ]) {
      expect(prometeContato(t), t).toBe(true);
    }
  });
});

describe("lista para copiar", () => {
  it("traz o que falta, um por linha, e muda quando algo chega", () => {
    const t = textoListaParaCopiar(casado, statusEssenciais(casado, []), [])!;
    expect(t).toMatch(/^Para começar a análise, preciso do seguinte:\n• /);
    expect(t).toContain("• Telefone e e-mail do cônjuge");
    const depois = textoListaParaCopiar(casado, statusEssenciais(casado, [{ tipo: "identidade", rotulo: "RG" }]), ["identidade"])!;
    expect(depois).toMatch(/^Para a análise, ainda falta:/);
    expect(depois).not.toContain("Seu RG");
  });

  it("sem estado civil no cadastro, inclui o cônjuge com a condição", () => {
    const p: PerfilDocs = { ...solteiro, estadoCivil: null };
    const t = textoListaParaCopiar(p, statusEssenciais(p, []), [])!;
    expect(t).toContain("• Se você é casado(a) ou vive em união estável: RG ou CNH, telefone e e-mail do cônjuge");
    expect(t).toContain("nem a Credios nem os bancos ligam ou escrevem para o cônjuge");
  });

  it("com o essencial entregue, vira a lista da próxima etapa; sem nada faltando, some", () => {
    const p = { ...casado, conjugeWhatsapp: "+5547999990000", conjugeEmail: "ana@exemplo.com" };
    const docs = comTudo(p);
    const tipos = docs.map((d) => d.tipo);
    const t = textoListaParaCopiar(p, statusEssenciais(p, docs), tipos)!;
    expect(t).toMatch(/^Para a próxima etapa, preciso destes documentos:\n• /);
    const depois = montarPagina(p, []).flatMap((b) => b.grupos.flatMap((g) => g.itens.map((i) => i.key)));
    expect(textoListaParaCopiar(p, statusEssenciais(p, docs), [...tipos, ...depois])).toBeNull();
  });
});

it("a falta do contato não muda o retrato da conferência", () => {
  const sem = statusEssenciais(casado, []);
  const com = statusEssenciais({ ...casado, conjugeWhatsapp: "+5547999990000", conjugeEmail: "a@exemplo.com" }, []);
  expect(retrato(sem, [])).toBe(retrato(com, []));
});

describe("leitura do que o cliente escreveu", () => {
  it("celular com DDD, em qualquer jeito de escrever", () => {
    for (const t of ["(47) 99999-1234", "47999991234", "+55 47 99999 1234", "047 99999-1234", "5547999991234"]) {
      expect(lerCelular(t), t).toBe("+5547999991234");
    }
    for (const t of ["99999-1234", "4733334444", "123", "", null, "(00) 99999-1234"]) expect(lerCelular(t)).toBeNull();
  });

  it("e-mail", () => {
    expect(lerEmail(" Ana.Souza@Exemplo.com.br ")).toBe("ana.souza@exemplo.com.br");
    for (const t of ["ana@", "ana.exemplo.com", "ana@exemplo", "a b@c.com", "ana@exemplo..com", ""]) expect(lerEmail(t)).toBeNull();
  });

  it("a IA só grava o que o cliente escreveu mesmo, e nunca o contato dele próprio", () => {
    const dele = { whatsapp: "+5547988887777", email: "joao@exemplo.com" };
    const lido = { telefone: "47 99999-1234", email: "Ana@exemplo.com" };
    expect(contatoDitoPeloCliente(lido, "o dela é 47 99999-1234 e ana@exemplo.com", dele)).toEqual({
      telefone: "+5547999991234",
      email: "ana@exemplo.com",
    });
    expect(contatoDitoPeloCliente(lido, "depois te mando", dele)).toEqual({ telefone: null, email: null });
    expect(
      contatoDitoPeloCliente({ telefone: "47988887777", email: "joao@exemplo.com" }, "47988887777 joao@exemplo.com", dele),
    ).toEqual({ telefone: null, email: null });
    // Cartão de contato do WhatsApp.
    expect(
      contatoDitoPeloCliente({ telefone: "+55 47 99999-1234", email: "" }, "👤 [contato enviado: Ana, +55 47 99999-1234]", dele).telefone,
    ).toBe("+5547999991234");
  });

  it("mascarados", () => {
    expect(mascararCelular("+5547999991234")).toBe("(47) •••••-1234");
    expect(mascararEmail("ana@exemplo.com")).toBe("an•••@exemplo.com");
    expect(mascararCelular(null)).toBeNull();
    expect(mascararEmail("")).toBeNull();
  });
});
