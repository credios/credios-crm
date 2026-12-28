import { afterEach, describe, expect, it, vi } from "vitest";

// O que a conversa faz quando a pessoa sai do roteiro: ressalva na hora de
// confirmar, dado de cliente citado, correção, resposta que não responde.

import { confirmou, temRessalva } from "@/lib/whatsapp/parceiros/confirmacao";
import { completarLeitura, LEITURA_VAZIA, lerPorRegra } from "@/lib/whatsapp/parceiros/leitura";

import { CNPJ, confereTextos, CPF, EMAIL, Mundo, PORTAL } from "./heloisa-parceiros-mundo";

const OUTRO_CPF = "111.444.777-35";
const SO_SIM = "Se os dados do resumo estiverem certos, responda só *sim*.";
type Leitura = Record<string, unknown>;

/** Conversa parada no resumo, com tudo informado. */
async function noResumo(tipo: "pf" | "pj" = "pf"): Promise<Mundo> {
  const m = new Mundo();
  await m.diz("quero ser parceiro", {});
  await m.diz("imóvel, por aqui", { produtos: ["CGI"], canal: "aqui" });
  if (tipo === "pj") {
    await m.diz(`${CNPJ} Alfa Ltda, assina Marina Souza ${CPF}`, {
      documento: CNPJ,
      empresa: "Alfa Ltda",
      representante_nome: "Marina Souza",
      representante_cpf: CPF,
    });
    await m.diz("sim", { atividade_intermediacao: "sim" });
  } else await m.diz(`${CPF} Marina Souza`, { documento: CPF, nome: "Marina Souza" });
  await m.diz(EMAIL, { email: EMAIL });
  await m.diz("Blumenau SC", { cidade: "Blumenau", estado: "SC" });
  const [resumo] = await m.diz("corretora", { area_de_atuacao: "corretor" });
  expect(resumo).toContain("Está tudo certo?");
  return m;
}

afterEach(() => vi.restoreAllMocks());

describe("o que confirma o resumo", () => {
  it.each([
    "sim", "Sim!", "s", "isso", "isso mesmo", "tudo certo", "ok", "pode", "confirmo", "está certo", "👍", "👍🏽",
    "agora sim", "sim sim", "tá bom", "sim, pode cadastrar", "os dados estão corretos", "sim, obrigada",
    "sim, não precisa mudar nada", "tá ótimo, sem mais nada a mudar, não tem erro", "sim\npode fazer",
  ])("confirma: %s", (t) => expect(confirmou(t)).toBe(true));

  it.each([
    "sim, porém meu e-mail é outro", "sim, so troca o nome pra Marina Alves Souza", "sim\nah nao, o cpf ta errado",
    "sim\nespera, deixa eu ver o cpf", "sim, menos o e-mail", "Isso, só que a cidade é Itajaí", "não",
    "está certo o cpf mas o nome não", "tudo errado",
  ])("é para mudar: %s", (t) => {
    expect(confirmou(t)).toBe(false);
    expect(temRessalva(t)).toBe(true);
  });

  it.each(["ok pode fazer, só não esquece do contrato", "hmm", "certo?", "ok, e quanto eu ganho?", "pode ser amanhã", "isso não"])(
    "nem confirma nem diz o que mudar: %s",
    (t) => expect(confirmou(t)).toBe(false),
  );
});

describe("na hora de confirmar", () => {
  it.each(["sim, não precisa mudar nada", "👍", "tá ótimo, sem mais nada a mudar, não tem erro"])(
    "%s cadastra, sem depender da IA",
    async (t) => {
      const m = await noResumo();
      const antes = m.chamadasIa;
      await m.diz(t);
      expect(m.cadastrados).toHaveLength(1);
      expect(m.chamadasIa).toBe(antes);
    },
  );

  // A IA diz "sim" em todos: quem decide é o texto.
  it.each<[string | { texto: string }[], string]>([
    ["sim, porém meu e-mail é outro", "Pode me mandar o e-mail certo?"],
    [[{ texto: "sim" }, { texto: "ah nao, o cpf ta errado" }], "Pode me mandar o CPF certo?"],
    [[{ texto: "sim" }, { texto: "espera, deixa eu ver o cpf" }], "Pode me mandar o CPF certo?"],
    ["sim, mas tem coisa errada aí", "O que precisa mudar?"],
    ["ok pode fazer, só não esquece do contrato", SO_SIM],
    ["pode ser amanhã", SO_SIM],
  ])("%j não cadastra", async (falas, resposta) => {
    const m = await noResumo();
    expect(await m.diz(falas, { confirmacao: "sim" })).toEqual([resposta]);
    expect(m.cadastrados).toEqual([]);
    confereTextos(m);
  });

  it("a correção entra, o resumo volta e só então o sim vale", async () => {
    const m = await noResumo();
    await m.diz("sim, porém meu e-mail é outro", { confirmacao: "sim" });
    const [resumo] = await m.diz("marina2@exemplo.com.br", { email: "marina2@exemplo.com.br" });
    expect(resumo).toContain("Atualizado. Ficou assim:");
    expect(resumo).toContain("marina2@exemplo.com.br");
    await m.diz("agora sim");
    expect(m.cadastrados).toMatchObject([{ email: "marina2@exemplo.com.br" }]);

    const n = await noResumo();
    await n.diz("sim, so troca o nome pra Marina Alves Souza", { confirmacao: "sim", nome: "Marina Alves Souza" });
    expect(n.cadastrados).toEqual([]);
    await n.diz("sim");
    expect(n.cadastrados).toMatchObject([{ nome: "Marina Alves Souza" }]);
  });

  it("\"sim\" a \"o que precisa mudar?\" ainda não cadastra", async () => {
    const m = await noResumo();
    await m.diz("não", { confirmacao: "nao" });
    expect(await m.diz("sim", { confirmacao: "sim" })).toEqual([SO_SIM]);
    expect(m.cadastrados).toEqual([]);
    await m.diz("sim");
    expect(m.cadastrados).toHaveLength(1);
  });

  it("dúvida no resumo: responde e pede a confirmação", async () => {
    const m = await noResumo();
    const [r] = await m.diz("mas quanto eu ganho?", { assuntos: ["comissao"] });
    expect(r).toContain("1,5% até R$ 1 milhão");
    expect(r!.endsWith(SO_SIM)).toBe(true);
    expect(m.cadastrados).toEqual([]);
  });
});

describe("dado que não é da pessoa, ou que ela não escreveu", () => {
  it.each<["pf" | "pj", string, Leitura]>([
    ["pj", `consegue ver um cliente meu? o CPF dele é ${OUTRO_CPF} e o email joao@cliente.com`, { pedidos: ["dados_de_cliente"] }],
    ["pj", `consegue ver um cliente meu? o CPF dele é ${OUTRO_CPF}`, { pedidos: ["dados_de_cliente"], documento: OUTRO_CPF }],
    ["pf", "posso já mandar o cliente? email dele joao@cliente.com", { assuntos: ["como_indicar"], email: "joao@cliente.com" }],
    ["pf", `e o CPF do João é ${OUTRO_CPF}`, { documento: OUTRO_CPF }],
    ["pf", `segue o cpf do meu cliente ${OUTRO_CPF}`, { documento: OUTRO_CPF }],
  ])("%s: %s", async (tipo, fala, ia) => {
    const m = await noResumo(tipo);
    const antes = { ...m.conversa!.dados };
    await m.diz(fala, ia);
    expect(m.conversa!.dados).toEqual(antes);
  });

  it("na coleta, o CPF do cliente não responde ao pedido do documento", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro", {});
    await m.diz("imóvel, por aqui", { produtos: ["CGI"], canal: "aqui" });
    await m.diz(`o cpf do meu cliente é ${OUTRO_CPF}`, { documento: OUTRO_CPF });
    expect(m.conversa!.dados.documento).toBeUndefined();
    await m.diz(CPF, {});
    expect(m.conversa!.dados.documento).toBe("52998224725");
  });

  it("quem assina: \"o CPF dele\" é o dado pedido", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro", {});
    await m.diz("imóvel, por aqui", { produtos: ["CGI"], canal: "aqui" });
    await m.diz(`${CNPJ}, Alfa Ltda`, { documento: CNPJ, empresa: "Alfa Ltda" });
    await m.diz(`João Souza, o CPF dele é ${CPF}`, { representante_nome: "João Souza", representante_cpf: CPF });
    expect(m.conversa!.dados).toMatchObject({ representanteNome: "João Souza", representanteCpf: "52998224725" });
  });

  it("valor novo sem dizer que é para trocar: pergunta, e só troca com o sim", async () => {
    const m = await noResumo();
    expect(await m.diz("marina.nova@exemplo.com.br", { email: "marina.nova@exemplo.com.br" })).toEqual([
      "É para trocar o e-mail do cadastro para marina.nova@exemplo.com.br?",
    ]);
    expect(m.conversa!.dados.email).toBe(EMAIL);
    const [resumo] = await m.diz("sim");
    expect(resumo).toContain("marina.nova@exemplo.com.br");
    expect(m.cadastrados).toEqual([]);

    const n = await noResumo();
    expect(await n.diz(OUTRO_CPF, { documento: OUTRO_CPF })).toEqual([`É para trocar o documento do cadastro para ${OUTRO_CPF}?`]);
    expect(await n.diz("não", { confirmacao: "nao" })).toEqual([SO_SIM]);
    expect(n.conversa!.dados.documento).toBe("52998224725");
  });

  it("e-mail que a IA corrigiu ou montou não entra", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro", {});
    await m.diz("imóvel, por aqui", { produtos: ["CGI"], canal: "aqui" });
    await m.diz(`${CPF} Marina Souza`, { documento: CPF, nome: "Marina Souza" });
    expect((await m.diz("marina arroba gmail", { email: "marina@gmail.com" })).join()).toContain("O e-mail parece incompleto");
    expect(m.conversa!.dados.email).toBeUndefined();
    expect(await m.diz("é mariina@gmial.com", { email: "marina@gmail.com" })).toEqual(["O e-mail é mariina@gmial.com mesmo?"]);
    await m.diz("não, é marina@gmail.com", { email: "marina@gmail.com" });
    expect(m.conversa!.dados.email).toBe("marina@gmail.com");
    // E quem diz que é aquele mesmo fica com ele.
    const n = await noResumo();
    await n.diz("não, o e-mail é mariina@gmial.com", { confirmacao: "nao", email: "marina@gmail.com" });
    await n.diz("isso mesmo");
    expect(n.conversa!.dados.email).toBe("mariina@gmial.com");
    expect(n.cadastrados).toEqual([]);
  });

  it("cidade e estado que a pessoa não disse não entram", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro, atendo em Blumenau", { cidade: "Florianópolis", estado: "SC" });
    expect(m.conversa!.dados).toEqual({});
    await m.diz("atendo em Blumenau", { cidade: "Blumenau", estado: "SC" });
    expect(m.conversa!.dados).toEqual({ cidade: "Blumenau" });
  });

  it("a regra só completa o campo que foi perguntado", () => {
    const fala = `meu cpf é ${CPF} e o e-mail ${EMAIL}`;
    expect(completarLeitura(LEITURA_VAZIA, fala, "email").campos).toEqual({ email: EMAIL });
    expect(completarLeitura(LEITURA_VAZIA, fala, "documento").campos).toEqual({ documento: "52998224725" });
    expect(completarLeitura(LEITURA_VAZIA, fala, null).campos).toEqual({});
  });
});

describe("autorização, limite e parada", () => {
  it("o resumo diz o que o sim autoriza, com a política de privacidade", async () => {
    const m = await noResumo();
    const resumo = m.enviadas.at(-1)!;
    expect(resumo).toContain("Ao responder sim, você autoriza a Credios a usar estes dados para o cadastro e o contrato");
    expect(resumo).toContain(`${PORTAL}/privacidade`);
    expect(resumo.endsWith("Está tudo certo?")).toBe(true);
    confereTextos(m);
  });

  it("cadastros demais: nada é gravado, e a equipe recebe", async () => {
    const m = await noResumo();
    m.resultado = { tipo: "limite" };
    const [r] = await m.diz("sim");
    expect(r).toContain("preciso passar a conversa para a equipe");
    expect(m.conversa).toMatchObject({ situacao: "humano", parceiroId: null, humanoMotivo: "Muitos cadastros em pouco tempo" });
    confereTextos(m);
  });

  it("\"pare\" que não ficou gravado: silêncio do mesmo jeito, e a equipe sabe", async () => {
    const m = await noResumo();
    m.bloqueioGrava = false;
    await m.diz("não quero mais receber mensagens");
    expect(m.conversa!.situacao).toBe("parou");
    expect(m.avisos).toMatchObject([{ tipo: "parada" }]);
  });

  it("dúvida de quem está com o link: só diz que ele vale enquanto vale", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro, condomínio", { produtos: ["CONDOMINIO"] });
    await m.diz("manda o link", { canal: "link" });
    expect((await m.diz("quando eu recebo?", { assuntos: ["quando_recebe"] }))[0]).toContain("O link que enviei continua valendo.");
    m.passar(24 * 8, "Oito dias depois");
    const [r] = await m.diz("quando eu recebo?", { assuntos: ["quando_recebe"] });
    expect(r).toContain("O link que enviei já venceu. Quer um novo");
    confereTextos(m);
  });
});

describe("produtos", () => {
  it.each<[string, string[], string[]]>([
    ["também quero trabalhar com condomínio", ["CONDOMINIO"], ["CGI", "CONDOMINIO"]],
    ["além de imóvel, condomínio", ["CGI", "CONDOMINIO"], ["CGI", "CONDOMINIO"]],
    ["mais condomínio", ["CONDOMINIO"], ["CGI", "CONDOMINIO"]],
    ["quero os dois", ["CGI", "CONDOMINIO"], ["CGI", "CONDOMINIO"]],
    ["na verdade não quero mais imóvel, só condomínio", ["CONDOMINIO"], ["CONDOMINIO"]],
    ["só condomínio", ["CONDOMINIO"], ["CONDOMINIO"]],
  ])("%s", async (fala, lidos, ficam) => {
    const m = await noResumo();
    const r = await m.diz(fala, { produtos: lidos });
    expect(m.conversa!.dados.produtos).toEqual(ficam);
    // Explica o produto novo e mostra o resumo de novo.
    expect(r.at(-1)).toContain("Está tudo certo?");
  });
});

describe("resposta que não leva adiante", () => {
  const semAvanco = async (m: Mundo, fala: string, ia: Leitura) => {
    for (let i = 0; i < 2; i++) {
      await m.diz(fala, ia);
      expect(m.conversa!.situacao).toBe("ativa");
    }
    const [r] = await m.diz(fala, ia);
    expect(r).toContain("passei a conversa para a equipe");
    expect(m.conversa!.situacao).toBe("humano");
    expect(m.avisos).toHaveLength(1);
    confereTextos(m);
  };
  it("\"hmm\" no resumo: na 3ª vez a equipe assume", async () => semAvanco(await noResumo(), "hmm", { so_conversa: true }));
  it("\"não\" sem dizer o quê", async () => semAvanco(await noResumo(), "não", { confirmacao: "nao" }));
  it("\"tá bom\" no lugar do documento", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro", {});
    await m.diz("imóvel, por aqui", { produtos: ["CGI"], canal: "aqui" });
    await semAvanco(m, "tá bom", { so_conversa: true });
  });
  it("dúvida respondida no meio recomeça a conta", async () => {
    const m = await noResumo();
    for (let i = 0; i < 2; i++) await m.diz("hmm", { so_conversa: true });
    await m.diz("quando eu recebo?", { assuntos: ["quando_recebe"] });
    for (let i = 0; i < 2; i++) await m.diz("hmm", { so_conversa: true });
    expect(m.conversa!.situacao).toBe("ativa");
  });
});

describe("pedidos fora da ordem do roteiro", () => {
  it("pede o link antes de escolher o produto: o link vai na hora", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro", {});
    const [link, ...resto] = await m.diz("tá me manda o link então", { canal: "link" });
    expect(link).toContain(`${PORTAL}/cadastro/`);
    expect(resto).toEqual([]);
    expect(m.conversa!.etapa).toBe("link");
    // Mudou de ideia: por aqui, o produto ainda precisa ser perguntado.
    const [pergunta] = await m.diz("melhor por aqui", { canal: "aqui" });
    expect(pergunta).toContain("crédito para condomínio ou os dois?");
  });

  it("\"quero me cadastrar\" repete a pergunta, sem \"não entendi\"", async () => {
    const m = new Mundo();
    await m.diz("quero ser parceiro", {});
    await m.diz("garantia de imóvel", { produtos: ["CGI"] });
    expect(await m.diz("ok mas antes quero me cadastrar", {})).toEqual(["Prefere fazer o cadastro por aqui ou pelo link?"]);
    expect(m.conversa!.falhas).toBe(0);
  });

  it("\"e agora?\" de quem acabou de se cadastrar diz o que falta", async () => {
    const m = await noResumo();
    await m.diz("sim");
    const [r] = await m.diz("e agora, o que eu faço?", { assuntos: ["como_indicar"] });
    expect(r).toContain("Falta criar a senha");
  });

  it("custo para participar tem resposta, sem passar para a equipe", async () => {
    const m = new Mundo();
    await m.diz("quero parceria", {});
    const [r] = await m.diz("preciso pagar alguma coisa pra entrar?", { assuntos: ["custo_para_participar"] });
    expect(r).toContain("Não há custo para participar");
    expect(m.avisos).toEqual([]);
  });
});

describe("sem a IA", () => {
  it.each(["já te mando", "não tenho aqui", "depois eu vejo", "vou procurar", "um minuto", "espera aí", "não sei de cabeça"])(
    "%s é uma pausa, não a resposta",
    (t) => {
      for (const campo of ["empresa", "nome", "representante"] as const) {
        const l = lerPorRegra(t, campo);
        expect(l.campos).toEqual({});
        expect(l.pedidos).toEqual(["continuar_depois"]);
      }
    },
  );
  it("nome e razão social de verdade continuam entrando", () => {
    expect(lerPorRegra("Alfa Intermediações Ltda", "empresa").campos).toEqual({ empresa: "Alfa Intermediações Ltda" });
    expect(lerPorRegra("Marina Souza", "nome").campos).toEqual({ nome: "Marina Souza" });
    expect(lerPorRegra(`Marina Souza, cpf ${CPF}`, "representante").campos).toEqual({
      documento: "52998224725",
      representanteNome: "Marina Souza",
    });
    expect(lerPorRegra(EMAIL, "nome").campos).toEqual({});
  });
  it("a primeira mensagem recebe a apresentação, e não um \"não entendi\"", async () => {
    const m = new Mundo();
    const [r] = await m.diz("quero ser parceiro", new Error("fora"));
    expect(r).toContain("Que bom ter você por aqui.");
    expect(r).not.toContain("Não consegui");
  });
});

describe("síndico que quer o crédito para o condomínio", () => {
  it.each([
    ["sou síndico, quero o dinheiro pra obra do prédio"],
    ["quero o crédito para o meu condomínio"],
  ])("%s: vai para a equipe, sem o link do simulador de imóvel", async (fala) => {
    const m = await noResumo();
    const [r] = await m.diz(fala, { pedidos: ["credito_proprio"] });
    expect(r).toContain("O crédito para condomínio é da própria Credios");
    expect(r).not.toContain("simulador");
    expect(m.avisos).toMatchObject([{ tipo: "passou", motivo: "Quer crédito para o condomínio" }]);
    confereTextos(m);
  });
  it("na pergunta de desempate também", async () => {
    const m = new Mundo();
    await m.diz("sou síndico e quero indicar o condomínio pra receber o crédito", {});
    // A resposta que já estava na fila quando a pergunta saiu.
    const [r] = await m.responde("é o crédito pro condomínio", {});
    expect(r).toContain("O crédito para condomínio é da própria Credios");
    expect(m.conversa!.situacao).toBe("humano");
  });
});
