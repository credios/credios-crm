import { describe, expect, it } from "vitest";

import { nomeDeOutraPessoa, statusEssenciais } from "@/lib/documentos/essenciais";
import { momentoDocumentos, montarAndamento, novidadesDosBancos, type DadosAndamento } from "@/lib/piloto/andamento";
import {
  fraseNovidade,
  msgConferencia,
  msgDocumentosCompletos,
  msgExplicacao,
  problemaEmPalavras,
  resumoFaltando,
  textoAndamento,
  textoLembreteDocumentos,
  variaveisLembreteDocumentos,
} from "@/lib/piloto/mensagens";
import {
  escolheuHeloisa,
  FRASE_ESCOLHA_IA,
  horaDeLembrar,
  podeTentarDeNovo,
  proximoPassoLembrete,
  veioDaVarianteIa,
} from "@/lib/piloto/regras";

import { faltaAntesDosDocumentos } from "@/lib/whatsapp/base-credios";

const dia = (n: number) => new Date(Date.UTC(2027, 0, 5 + n, 15));

describe("escolha pela Heloísa", () => {
  it("reconhece a frase do botão e variações", () => {
    for (const t of [
      FRASE_ESCOLHA_IA,
      "quero seguir com a heloisa",
      "Oi! Quero continuar com a Heloísa, por favor",
      "quero ser atendida pela Heloísa",
    ]) {
      expect(escolheuHeloisa(t), t).toBe(true);
    }
  });
  it("não confunde com outra coisa", () => {
    for (const t of ["Oi Heloísa", "Não quero seguir com a Heloísa", "quero falar com o consultor", "obrigada, Heloísa"]) {
      expect(escolheuHeloisa(t), t).toBe(false);
    }
  });
  it("lê a variante no cadastro de uma etapa e no de duas", () => {
    expect(veioDaVarianteIa({ variante: "B" })).toBe(true);
    expect(veioDaVarianteIa({ parcial: { variante: "A" }, completo: { variante: "B" } })).toBe(true);
    expect(veioDaVarianteIa({ completo: {} })).toBe(false);
    expect(veioDaVarianteIa(null)).toBe(false);
  });
});

describe("lembretes de documentos", () => {
  const passo = (enviados: number, ultimoSinal: Date, ultimoLembrete: Date | null, agora: Date) =>
    proximoPassoLembrete({ enviados, ultimoSinal, ultimoLembrete, agora });

  it("1º, 3º e 7º dia, e depois passa ao consultor", () => {
    expect(passo(0, dia(0), null, dia(0.9)).tipo).toBe("esperar");
    expect(passo(0, dia(0), null, dia(1))).toEqual({ tipo: "lembrar", numero: 1 });
    expect(passo(1, dia(0), dia(1), dia(2)).tipo).toBe("esperar");
    expect(passo(1, dia(0), dia(1), dia(3))).toEqual({ tipo: "lembrar", numero: 2 });
    expect(passo(2, dia(0), dia(3), dia(7))).toEqual({ tipo: "lembrar", numero: 3 });
    expect(passo(3, dia(0), dia(7), dia(7.5)).tipo).toBe("esperar");
    expect(passo(3, dia(0), dia(7), dia(8)).tipo).toBe("passar_ao_consultor");
  });

  it("lembrete que a Meta recusa três vezes passa ao consultor, sem insistir", () => {
    const p = { enviados: 0, ultimoSinal: dia(0), ultimoLembrete: dia(3), falhas: 3 };
    expect(proximoPassoLembrete({ ...p, agora: dia(3.5) }).tipo).toBe("esperar");
    expect(proximoPassoLembrete({ ...p, agora: dia(4) }).tipo).toBe("passar_ao_consultor");
    expect(proximoPassoLembrete({ ...p, falhas: 2, agora: dia(4) })).toEqual({ tipo: "lembrar", numero: 1 });
  });

  it("lembrete que não saiu é tentado no dia seguinte, sem esperar o prazo todo", () => {
    const p = { enviados: 2, ultimoSinal: dia(0), ultimoLembrete: dia(7), falhas: 1, agora: dia(8) };
    expect(proximoPassoLembrete({ ...p, ultimoFalhou: true })).toEqual({ tipo: "lembrar", numero: 3 });
    expect(proximoPassoLembrete({ ...p, ultimoFalhou: false }).tipo).toBe("esperar");
  });

  it("aviso recusado: três tentativas, com uma hora entre elas", () => {
    const agora = dia(1);
    const ha = (min: number) => new Date(agora.getTime() - min * 60_000);
    expect(podeTentarDeNovo([], agora)).toBe(true);
    expect(podeTentarDeNovo([ha(59)], agora)).toBe(false);
    expect(podeTentarDeNovo([ha(61)], agora)).toBe(true);
    expect(podeTentarDeNovo([ha(300), ha(200), ha(100)], agora)).toBe(false);
  });
  it("quem responde ganha tempo, sem ganhar lembrete a mais", () => {
    expect(passo(1, dia(2.5), dia(1), dia(3)).tipo).toBe("esperar");
    expect(passo(1, dia(2.5), dia(1), dia(4.5))).toEqual({ tipo: "lembrar", numero: 2 });
    expect(passo(3, dia(9), dia(7), dia(9.5)).tipo).toBe("esperar");
  });
  it("só em dia de expediente, das 9h às 17h", () => {
    const h = (diaSemana: number, hora: number, sem = false) =>
      horaDeLembrar({ semExpediente: sem, diaSemana, hora });
    expect(h(1, 9)).toBe(true);
    expect(h(5, 16)).toBe(true);
    expect(h(5, 17)).toBe(false);
    expect(h(1, 8)).toBe(false);
    expect(h(6, 10)).toBe(false);
    expect(h(1, 10, true)).toBe(false);
  });
});

describe("textos ao cliente", () => {
  const textos = [
    msgExplicacao({ nome: "Ana", envio: "comecar" }),
    msgExplicacao({ nome: "Ana", envio: "completo", quem: "o Gabriel" }),
    msgDocumentosCompletos({ nome: "Ana", quem: "o Gabriel", url: "https://x/portal/t", dentroDoHorario: false }),
    ...([1, 2, 3] as const).map((n) => textoLembreteDocumentos(n, { nome: "Ana", faltando: "matrícula" })),
    textoAndamento({ nome: "Ana", novidade: "chegou uma proposta de Inter" }),
  ];
  it("sem travessão e sem promessa que não é nossa", () => {
    for (const t of textos) {
      expect(t).not.toMatch(/—|–/);
      expect(t).not.toMatch(/garantimos|aprovação garantida|aprovado|automaticamente/i);
    }
  });
  it("diz que quem confere e envia é uma pessoa", () => {
    expect(textos[0]).toMatch(/consultor confere/);
    expect(textos[2]).toMatch(/O Gabriel confere o seu caso e envia/);
    expect(textos[2]).toMatch(/segunda a sexta/);
  });
  it("a explicação faz uma pergunta só", () => {
    expect(textos[0]!.match(/\?/g)).toHaveLength(1);
    expect(textos[1]!.match(/\?/g)).toHaveLength(1);
  });
  it("a explicação não pede de novo o que o cliente já fez", () => {
    const com = (envio: "junto" | "andamento" | "completo") =>
      msgExplicacao({ nome: "Ana", envio, quem: "o Gabriel" });
    expect(com("completo")).toMatch(/já chegaram/);
    expect(com("completo")).not.toMatch(/você envia os documentos/);
    expect(com("andamento")).toMatch(/termina de enviar/);
    expect(com("andamento")).not.toMatch(/te mandar o seu link/);
    expect(com("junto")).not.toMatch(/\?/);
  });
  it("a explicação conta da Credios só o que ele ainda não ouviu", () => {
    const base = { nome: "Ana", envio: "comecar" as const };
    const tudo = msgExplicacao(base);
    expect(tudo).toMatch(/mais de 30 bancos, fundos e fintechs/);
    expect(tudo).toMatch(/quem nos remunera é a instituição/);
    expect(faltaAntesDosDocumentos([tudo])).toEqual([]);
    expect(tudo).toMatch(/corrigida todo mês pela inflação/);
    expect(tudo.length).toBeLessThan(1100);
    const curta = msgExplicacao({ ...base, jaOuviu: new Set(["parceiros", "sem_custo", "sem_compromisso"]) });
    expect(curta).not.toMatch(/A Credios:/);
    expect(curta).toMatch(/\*Parcela e custos:\*/);
    // Lembrar da garantia a quem pediu crédito com garantia soa como robô (owner, 28/12/2026).
    expect(tudo).not.toMatch(/Garantia:|retom/);
    expect(msgExplicacao({ ...base, jaOuviu: new Set(["parceiros"]) })).toMatch(/\*A Credios:\* você não paga nada à Credios/);
    // Já ouviu tudo na conversa: sobra o próximo passo, em poucas linhas.
    const minima = msgExplicacao({
      ...base,
      jaOuviu: new Set(["parceiros", "sem_custo", "sem_compromisso", "correcao", "custos", "caminho"]),
    });
    expect(minima).not.toMatch(/\*/);
    expect(minima.length).toBeLessThan(420);
  });
  it("a resposta da Heloísa sai antes da explicação, sem agradecer duas vezes", () => {
    const t = msgExplicacao({ nome: "Ana", envio: "comecar", resposta: "A sua mãe manda o RG e a matrícula." });
    expect(t.startsWith("A sua mãe manda o RG e a matrícula.")).toBe(true);
    expect(t).not.toMatch(/Obrigada/);
  });
  it("explica a troca de escritura por matrícula", () => {
    const t = problemaEmPalavras("parece ser outro documento: a escritura do imóvel");
    expect(t).toMatch(/outro documento/);
    expect(t).toMatch(/Cartório de Registro de Imóveis/);
  });
  it("variáveis do modelo sem quebra de linha e sem ficar vazias", () => {
    const faltando = resumoFaltando([
      { rotulo: "Seu RG ou CNH" },
      { rotulo: "Matrícula do imóvel" },
      { rotulo: "IPTU" },
      { rotulo: "Seus extratos" },
    ]);
    expect(faltando).toBe("seu RG ou CNH, matrícula do imóvel, IPTU e mais 1 item");
    for (const n of [1, 2, 3] as const) {
      for (const v of variaveisLembreteDocumentos(n, { nome: "", faltando })) {
        expect(v.trim()).not.toBe("");
        expect(v).not.toMatch(/\n/);
      }
    }
  });
});

it("lista cortada ainda cita a matrícula, que é a que mais demora", () => {
  const itens = ["RG do cônjuge", "Capa do IPTU", "Seus extratos", "Seu Imposto de Renda", "Matrícula do imóvel"];
  expect(resumoFaltando(itens.map((rotulo) => ({ rotulo })), 3)).toBe(
    "RG do cônjuge, capa do IPTU, mais 2 itens e matrícula do imóvel",
  );
});

describe("conferência que volta ao cliente", () => {
  it("separa o que chegou, o que refazer e o que falta", () => {
    const t = msgConferencia({
      nome: "Ana",
      temLink: true,
      itens: [
        { key: "identidade", rotulo: "Seu RG ou CNH", ok: true, pendencia: null },
        { key: "matricula", rotulo: "Matrícula do imóvel", ok: false, pendencia: null },
        { key: "iptu", rotulo: "IPTU", ok: false, pendencia: "não consegui ler o arquivo" },
        { key: "irpf", rotulo: "Seu Imposto de Renda", ok: false, pendencia: null },
      ],
    });
    expect(t).toMatch(/\*Recebido:\* seu RG ou CNH\./);
    expect(t).toMatch(/• IPTU: não deu para ler/);
    // Do mais fácil ao mais demorado: a matrícula por último.
    expect(t).toMatch(/\*Ainda falta:\*\n• Seu Imposto de Renda\n• Matrícula do imóvel/);
    expect(t).toMatch(/pelo seu link ou por aqui mesmo/);
  });
  it("não cita o link para quem só mandou pela conversa", () => {
    const itens = [{ key: "matricula", rotulo: "Matrícula do imóvel", ok: false, pendencia: null }];
    const t = msgConferencia({ nome: "Ana", itens, temLink: false });
    expect(t).not.toMatch(/link/);
    expect(t).toMatch(/tudo junto ou um de cada vez, por aqui mesmo/);
  });
  it("diz qual arquivo mandado de uma vez precisa vir de novo", () => {
    const itens = [{ key: "matricula", rotulo: "Matrícula do imóvel", ok: false, pendencia: null }];
    const t = msgConferencia({
      nome: "Ana",
      itens,
      temLink: true,
      semLugar: [
        { nome: "extrato.pdf", motivo: "senha" },
        { nome: "boleto.pdf", motivo: "nao_reconhecido" },
      ],
    });
    expect(t).toMatch(/\*Alguns detalhes:\*/);
    expect(t).toMatch(/• Arquivo “extrato\.pdf”: .*senha/);
    expect(t).toMatch(/• Arquivo “boleto\.pdf”: não reconheci/);
  });
});

describe("documento de outra pessoa", () => {
  const cliente = { nome: "Ana Maria Souza", conjugeNome: "Pedro Lima" };
  const lido = (nome: string, tipoLido = "identidade", pessoa = "outra") => ({ nome, tipoLido, pessoa });
  it("aponta o nome de quem não é o cliente nem o cônjuge", () => {
    expect(nomeDeOutraPessoa(lido("CARLOS DA SILVA"), cliente)).toBe("Carlos da Silva");
  });
  it("não aponta o cônjuge, o próprio cliente, matrícula ou sócio de empresa", () => {
    expect(nomeDeOutraPessoa(lido("PEDRO HENRIQUE LIMA"), cliente)).toBeNull();
    expect(nomeDeOutraPessoa(lido("Ana Souza"), cliente)).toBeNull();
    expect(nomeDeOutraPessoa(lido("Carlos Silva", "matricula"), cliente)).toBeNull();
    expect(nomeDeOutraPessoa(lido("Carlos Silva"), { ...cliente, tipoPessoa: "Pessoa Jurídica" })).toBeNull();
    expect(nomeDeOutraPessoa(lido("Carlos Silva"), { ...cliente, imovelTitular: "familiar" })).toBeNull();
    expect(nomeDeOutraPessoa(lido("Carlos Silva", "identidade", "titular"), cliente)).toBeNull();
  });
  it("não conta até ser aceito, e depois avisa o consultor", () => {
    const perfil = { estadoCivil: "Solteiro(a)", conjugeCompoeRenda: false };
    const doc = { tipo: "identidade", legivel: true };
    const item = (extra: object) =>
      statusEssenciais(perfil, [{ ...doc, ...extra } as never]).find((i) => i.key === "identidade")!;
    expect(item({ outraPessoa: "Carlos Silva" })).toMatchObject({
      ok: false,
      pendencia: "parece estar em nome de Carlos Silva",
    });
    expect(item({ outraPessoaAceita: "Carlos Silva" })).toMatchObject({
      ok: true,
      observacao: "em nome de Carlos Silva",
    });
  });
});

describe("andamento na página do cliente", () => {
  const base: DadosAndamento = {
    status: "novo",
    criadoEm: dia(0),
    conversaEm: dia(0),
    documentos: { recebidos: 0, total: 5, completo: false, completoEm: null },
    bancos: [],
    consultor: "Gabriel",
  };
  const banco = (status: DadosAndamento["bancos"][number]["status"], nome = "Inter") => ({
    banco: nome,
    status,
    enviadoEm: dia(2),
    atualizadoEm: dia(3),
  });
  const atual = (d: DadosAndamento) => montarAndamento(d).etapas.find((e) => e.estado === "atual")?.id;

  it("caminha etapa a etapa", () => {
    expect(atual({ ...base, conversaEm: null })).toBe("conversa");
    expect(atual(base)).toBe("documentos");
    const prontos = { ...base, documentos: { recebidos: 5, total: 5, completo: true, completoEm: dia(1) } };
    expect(atual(prontos)).toBe("envio");
    expect(atual({ ...prontos, bancos: [banco("em_analise")] })).toBe("analise");
    expect(atual({ ...prontos, bancos: [banco("proposta_emitida")] })).toBe("proposta");
    expect(atual({ ...prontos, status: "fechado", bancos: [banco("aprovado")] })).toBeUndefined();
  });
  it("diz de quem é a vez", () => {
    expect(montarAndamento(base).vezDoCliente).toBe(true);
    expect(montarAndamento({ ...base, bancos: [banco("em_analise")] }).vezDoCliente).toBe(false);
    expect(montarAndamento({ ...base, bancos: [banco("pendencia")] }).vezDoCliente).toBe(true);
    const prontos = { ...base, documentos: { recebidos: 5, total: 5, completo: true, completoEm: dia(1) } };
    expect(montarAndamento(base).vez).toBe("Agora é com você");
    expect(montarAndamento({ ...prontos, artigo: "o" }).vez).toBe("Agora é com o Gabriel");
    expect(montarAndamento({ ...prontos, consultor: null }).vez).toBe("Agora é com o consultor");
    expect(montarAndamento({ ...prontos, bancos: [banco("em_analise")] }).vez).toBe("Agora é com o banco");
    expect(montarAndamento({ ...prontos, status: "fechado" }).vez).toBeNull();
  });
  it("conta o que falta e só fala em conferência quando chegou tudo", () => {
    expect(momentoDocumentos(0, 6).titulo).toBe("Agora faltam os seus documentos");
    expect(momentoDocumentos(2, 6).titulo).toBe("Faltam 4 documentos para a análise começar");
    expect(momentoDocumentos(5, 6).titulo).toBe("Falta 1 documento para a análise começar");
    expect(momentoDocumentos(6, 6)).toMatchObject({ vezDoCliente: false, vez: "Agora é com a gente" });
    expect(momentoDocumentos(0, 6, true).titulo).toBe("Estamos separando os seus arquivos");
  });
  it("apresenta o consultor e diz que é ele quem envia aos bancos", () => {
    const m = montarAndamento({ ...base, documentos: { recebidos: 5, total: 5, completo: true, completoEm: dia(1) } });
    expect(m.detalhe).toMatch(/^Gabriel, consultor da Credios, confere o seu caso e envia aos bancos/);
  });
  it("conta só os bancos que ainda analisam e não repete o título na linha do banco", () => {
    const bancos = [banco("em_analise"), banco("enviado", "Creditas"), banco("recusado", "C6")];
    expect(montarAndamento({ ...base, bancos }).titulo).toBe("O seu pedido está em análise em 2 bancos");
    const proposta = montarAndamento({ ...base, bancos: [banco("proposta_emitida"), banco("recusado", "C6")] });
    expect(proposta.bancos.map((b) => b.detalhe)).toEqual([null, "O consultor fala com você sobre o resultado."]);
  });
  it("contrato assinado não mostra a situação antiga dos bancos", () => {
    expect(montarAndamento({ ...base, status: "fechado", bancos: [banco("aprovado")] })).toMatchObject({
      titulo: "Contrato assinado",
      bancos: [],
    });
  });
  it("recusa e encerramento sem motivo nem status interno", () => {
    const recusa = montarAndamento({ ...base, bancos: [banco("recusado")] });
    const fim = montarAndamento({ ...base, status: "desqualificado", bancos: [banco("recusado")] });
    expect(JSON.stringify([recusa, fim])).not.toMatch(/recus|reprov|score|desqualific|negad/i);
    expect(fim).toMatchObject({ encerrado: true, etapas: [], bancos: [] });
  });
  it("avisa cada novidade uma vez", () => {
    const bancos = [banco("enviado"), banco("proposta_emitida", "Creditas"), banco("recusado", "C6")];
    const novas = novidadesDosBancos(bancos, new Set());
    expect(novas).toEqual([
      { banco: "Inter", fato: "enviado" },
      { banco: "Creditas", fato: "proposta" },
    ]);
    expect(fraseNovidade(novas, "o Gabriel")).toBe(
      "chegou uma proposta da Creditas, e o Gabriel vai te apresentar as condições. Além disso, o seu pedido foi enviado para análise no Inter",
    );
    expect(novidadesDosBancos(bancos, new Set(["Inter:enviado", "Creditas:proposta"]))).toEqual([]);
  });
});
