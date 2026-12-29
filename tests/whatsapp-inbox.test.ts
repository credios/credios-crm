import { afterEach, describe, expect, it, vi } from "vitest";

import {
  chaveRegistroDoDia,
  chaveWhatsapp,
  destinoMeta,
  diaEmBrasilia,
  ehChaveValida,
  ehSoCortesia,
  escolherLeadDaConversa,
  estaArquivada,
  estaEsperando,
  janelaAberta,
  janelaFechaEm,
  legendaSemMarcador,
  lerCursor,
  motivoFalhaEntrega,
  motivoFalhaEnvio,
  normalizarTexto,
  podeResponderAutomatico,
  previaMensagem,
  textoEnviosDoDia,
} from "@/lib/whatsapp/inbox/regras";
import { iniciais, quandoCurto, rotuloDia, telefoneLegivel } from "@/components/whatsapp-inbox/formatos";
import {
  emailDoNumero,
  lerNumerosMonitorados,
  numeroDaCaixa,
  numeroParaEnviar,
  numerosDaCaixa,
  numerosDoUsuario,
  papelDoNumero,
  usuarioDoNumero,
} from "@/lib/whatsapp/inbox/numeros";

const H = 60 * 60 * 1000;
const D = 24 * H;
const agora = new Date("2026-12-04T15:00:00.000Z"); // 12:00 em Brasília

describe("chave da conversa (últimos 8 dígitos, como o acharLead)", () => {
  it("junta o celular com e sem o 9", () => {
    expect(chaveWhatsapp("5547999998888")).toBe("99998888");
    expect(chaveWhatsapp("554799998888")).toBe("99998888");
    expect(chaveWhatsapp("+55 (47) 99999-8888")).toBe("99998888");
  });
  it("número curto não vira conversa", () => {
    expect(chaveWhatsapp("1234567")).toBeNull();
    expect(chaveWhatsapp(null)).toBeNull();
    expect(chaveWhatsapp("")).toBeNull();
  });
  it("valida a chave que chega na URL", () => {
    expect(ehChaveValida("99998888")).toBe(true);
    expect(ehChaveValida("9999888")).toBe(false);
    expect(ehChaveValida("9999888a")).toBe(false);
    expect(ehChaveValida("../../x")).toBe(false);
    expect(ehChaveValida(undefined)).toBe(false);
  });
});

describe("janela de 24h do Meta", () => {
  it("aberta até 24h depois da última mensagem do cliente", () => {
    expect(janelaAberta(new Date(agora.getTime() - 23 * H), agora)).toBe(true);
    expect(janelaAberta(new Date(agora.getTime() - 24 * H), agora)).toBe(false);
    expect(janelaAberta(new Date(agora.getTime() - 25 * H), agora)).toBe(false);
  });
  it("cliente que nunca escreveu: fechada", () => {
    expect(janelaAberta(null, agora)).toBe(false);
    expect(janelaFechaEm(null)).toBeNull();
  });
  it("fecha 24h depois", () => {
    expect(janelaFechaEm(new Date("2026-12-04T10:00:00Z"))?.toISOString()).toBe("2026-12-05T10:00:00.000Z");
  });
});

describe("esperando resposta", () => {
  const msg = (horasAtras: number) => new Date(agora.getTime() - horasAtras * H);
  it("cliente escreveu depois da última resposta", () => {
    expect(
      estaEsperando({ ultimaEntradaEm: msg(1), ultimaRespostaEm: msg(2), resolvidaEm: null }, agora),
    ).toBe(true);
  });
  it("respondida depois da mensagem: não espera", () => {
    expect(
      estaEsperando({ ultimaEntradaEm: msg(2), ultimaRespostaEm: msg(1), resolvidaEm: null }, agora),
    ).toBe(false);
  });
  it("dada como resolvida depois da mensagem: não espera; mensagem nova volta a esperar", () => {
    expect(
      estaEsperando({ ultimaEntradaEm: msg(3), ultimaRespostaEm: null, resolvidaEm: msg(1) }, agora),
    ).toBe(false);
    expect(
      estaEsperando({ ultimaEntradaEm: msg(0.5), ultimaRespostaEm: null, resolvidaEm: msg(1) }, agora),
    ).toBe(true);
  });
  it("mensagem com mais de 7 dias não conta", () => {
    expect(
      estaEsperando({ ultimaEntradaEm: msg(8 * 24), ultimaRespostaEm: null, resolvidaEm: null }, agora),
    ).toBe(false);
  });
  it("conversa só nossa (cliente nunca escreveu): não espera", () => {
    expect(estaEsperando({ ultimaEntradaEm: null, ultimaRespostaEm: msg(1), resolvidaEm: null }, agora)).toBe(false);
  });
});

describe("resposta automática a número sem cadastro", () => {
  it("primeira vez: sai", () => {
    expect(podeResponderAutomatico({ autoRespostaEm: null, ultimaRespostaEquipeEm: null }, agora)).toBe(true);
  });
  it("no máximo uma a cada 24h", () => {
    const ha = (h: number) => new Date(agora.getTime() - h * H);
    expect(podeResponderAutomatico({ autoRespostaEm: ha(2), ultimaRespostaEquipeEm: null }, agora)).toBe(false);
    expect(podeResponderAutomatico({ autoRespostaEm: ha(25), ultimaRespostaEquipeEm: null }, agora)).toBe(true);
  });
  it("não sai se a equipe respondeu o número nos últimos 7 dias", () => {
    const ha = (d: number) => new Date(agora.getTime() - d * D);
    expect(podeResponderAutomatico({ autoRespostaEm: null, ultimaRespostaEquipeEm: ha(3) }, agora)).toBe(false);
    expect(podeResponderAutomatico({ autoRespostaEm: null, ultimaRespostaEquipeEm: ha(8) }, agora)).toBe(true);
  });
});

describe("texto da resposta", () => {
  it("tira espaço sobrando e recusa vazio ou longo demais", () => {
    expect(normalizarTexto("  oi\r\ntudo bem?  ")).toBe("oi\ntudo bem?");
    expect(normalizarTexto("   ")).toBeNull();
    expect(normalizarTexto(42)).toBeNull();
    expect(normalizarTexto("a".repeat(4096))).toHaveLength(4096);
    expect(normalizarTexto("a".repeat(4097))).toBeNull();
  });
});

describe("número do lead para o Meta", () => {
  it("E.164 vai como está", () => {
    expect(destinoMeta("+5547999998888")).toBe("5547999998888");
    expect(destinoMeta("+15551234567")).toBe("15551234567");
  });
  it("brasileiro salvo sem o 55 ganha o 55", () => {
    expect(destinoMeta("(47) 99999-8888")).toBe("5547999998888");
    expect(destinoMeta("4733334444")).toBe("554733334444");
  });
  it("vazio ou curto: nenhum destino", () => {
    expect(destinoMeta(null)).toBeNull();
    expect(destinoMeta("1234")).toBeNull();
  });
});

describe("prévia e legenda", () => {
  it("tira o marcador que a Heloísa usa para fotos e PDFs", () => {
    expect(legendaSemMarcador("📎 [o cliente enviou uma foto, já salva nos documentos do lead]: matrícula")).toBe(
      "matrícula",
    );
    expect(legendaSemMarcador("📎 [o cliente enviou um arquivo (ir.pdf), já salvo nos documentos do lead]")).toBeNull();
    expect(legendaSemMarcador("texto normal")).toBe("texto normal");
  });
  it("prévia de arquivo e de texto", () => {
    expect(previaMensagem("📎 [o cliente enviou uma foto]", "image/jpeg")).toBe("📷 Foto");
    expect(previaMensagem("📎 [o cliente enviou um arquivo (x.pdf)]: segue", "application/pdf")).toBe("📄 PDF · segue");
    expect(previaMensagem("oi\n\ntudo   bem", null)).toBe("oi tudo bem");
    expect(previaMensagem(null, null)).toBe("");
  });
});

describe("cursor de paginação", () => {
  it("aceita o texto do Postgres com microssegundos", () => {
    expect(lerCursor("2026-12-04 15:00:00.123456+00|99998888")).toEqual({
      em: "2026-12-04 15:00:00.123456+00",
      id: "99998888",
    });
    expect(lerCursor("2026-12-04 15:00:00+00|0b8f6e0e-6a39-4d8e-9a77-2c3b4f1e9d10")?.id).toBe(
      "0b8f6e0e-6a39-4d8e-9a77-2c3b4f1e9d10",
    );
  });
  it("recusa cursor quebrado ou injetado", () => {
    expect(lerCursor(null)).toBeNull();
    expect(lerCursor("abc")).toBeNull();
    expect(lerCursor("2026-12-04 15:00:00+00|x'; drop table leads;--")).toBeNull();
    expect(lerCursor("ontem|99998888")).toBeNull();
  });
});

describe("motivo de falha do Meta", () => {
  it("janela fechada", () => {
    expect(motivoFalhaEnvio({ status: 400, corpo: '{"error":{"code":131047}}' })).toMatch(/24h/);
  });
  it("sem rede", () => {
    expect(motivoFalhaEnvio({ status: 0, corpo: null })).toMatch(/internet/);
  });
  it("erro desconhecido tem frase genérica", () => {
    expect(motivoFalhaEnvio({ status: 500, corpo: "x" })).toMatch(/não aceitou/);
  });
});

describe("formatos da tela", () => {
  it("horário curto como no WhatsApp", () => {
    expect(quandoCurto("2026-12-04T13:05:00Z", agora)).toBe("10:05");
    expect(quandoCurto("2026-12-03T13:05:00Z", agora)).toBe("Ontem");
    expect(quandoCurto("2026-11-20T13:05:00Z", agora)).toBe("20/11");
  });
  it("separador de dia", () => {
    expect(rotuloDia("2026-12-04T02:00:00Z", agora)).toBe("Ontem"); // 23h do dia 3 em Brasília
    expect(rotuloDia("2026-12-04T12:00:00Z", agora)).toBe("Hoje");
  });
  it("telefone e iniciais", () => {
    expect(telefoneLegivel("5547999998888")).toBe("+55 47 99999-8888");
    expect(telefoneLegivel("15551234567")).toBe("+15551234567");
    expect(iniciais("Maria da Silva")).toBe("MS");
    expect(iniciais("+5547999998888")).toBe("88");
    expect(iniciais("")).toBe("?");
  });
});

describe("números acompanhados (WHATSAPP_NUMEROS_MONITORADOS)", () => {
  it("lê id:nome separados por vírgula", () => {
    expect(lerNumerosMonitorados("123456789012345:Rodrigo, 998877665544332:Ana")).toEqual([
      { id: "123456789012345", rotulo: "Rodrigo", somenteLeitura: true },
      { id: "998877665544332", rotulo: "Ana", somenteLeitura: true },
    ]);
  });
  it("ignora entrada malformada ou repetida e dá nome a quem veio sem", () => {
    expect(lerNumerosMonitorados("abc:X,123456789012345:Rodrigo,123456789012345:Outro,55555555555")).toEqual([
      { id: "123456789012345", rotulo: "Rodrigo", somenteLeitura: true },
      { id: "55555555555", rotulo: "Número 5555", somenteLeitura: true },
    ]);
    expect(lerNumerosMonitorados(undefined)).toEqual([]);
    expect(lerNumerosMonitorados("")).toEqual([]);
  });
});

describe("dois números acompanhados ao mesmo tempo (Rodrigo e Gabriel)", () => {
  const valor = "111111111111111:Rodrigo,222222222222222:Gabriel:gabriel@credios.com.br";
  const usuarios = [
    { id: "g", nome: "Gabriel Marinho Meirelles", email: "gabriel@credios.com.br", ativo: true },
    { id: "r", nome: "Rodrigo Audi", email: "rodrigo@credios.com.br", ativo: true },
  ];
  afterEach(() => vi.unstubAllEnvs());

  it("cada mensagem vai para a aba do número que a recebeu; o da Heloísa continua dela", () => {
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "999999999999999");
    vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", valor);
    expect(papelDoNumero("111111111111111")).toMatchObject({ tipo: "monitorado", numero: { rotulo: "Rodrigo" } });
    expect(papelDoNumero("222222222222222")).toMatchObject({ tipo: "monitorado", numero: { rotulo: "Gabriel" } });
    expect(papelDoNumero("999999999999999")).toEqual({ tipo: "principal" });
    expect(papelDoNumero("333333333333333")).toEqual({ tipo: "desconhecido" });
  });

  it("o registro na ficha sai no nome do dono de cada número", () => {
    const dono = (id: string, rotulo: string) =>
      usuarioDoNumero({ rotulo }, emailDoNumero(valor, id), usuarios)?.id;
    expect(dono("111111111111111", "Rodrigo")).toBe("r");
    expect(dono("222222222222222", "Gabriel")).toBe("g");
  });

  it("cada pessoa tem só o próprio número; quem não tem, nenhum", () => {
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "999999999999999");
    vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", valor);
    expect(numerosDoUsuario("r", usuarios)).toEqual(["111111111111111"]);
    expect(numerosDoUsuario("g", usuarios)).toEqual(["222222222222222"]);
    expect(numerosDoUsuario("outro", usuarios)).toEqual([]);
    // Dois ativos com o mesmo primeiro nome: não dá para saber de quem é.
    const outroRodrigo = { id: "r2", nome: "Rodrigo Souza", email: "r2@credios.com.br", ativo: true };
    expect(numerosDoUsuario("r", [...usuarios, outroRodrigo])).toEqual([]);
    expect(numerosDoUsuario("r2", [...usuarios, outroRodrigo])).toEqual([]);
    vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", "");
    expect(numerosDoUsuario("r", usuarios)).toEqual([]);
  });

  it("o mesmo cliente falando com os dois: um registro por número, sem misturar", () => {
    const chaves = ["111111111111111", "222222222222222"].map((n) => chaveRegistroDoDia(n, "lead-1", "2026-12-28"));
    expect(new Set(chaves).size).toBe(2);
  });

  it("só o dono responde pelo número dele; o dos outros é só leitura", () => {
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "999999999999999");
    vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", valor);
    const leitura = (email?: string) => numerosDaCaixa(email).map((n) => [n.rotulo, n.somenteLeitura]);
    expect(leitura("Gabriel@Credios.com.br")).toEqual([["Credios", false], ["Rodrigo", true], ["Gabriel", false]]);
    // O número do Rodrigo está sem e-mail: nem ele responde por lá.
    expect(leitura("rodrigo@credios.com.br")).toEqual([["Credios", false], ["Rodrigo", true], ["Gabriel", true]]);
    expect(leitura()).toEqual([["Credios", false], ["Rodrigo", true], ["Gabriel", true]]);
  });

  it("enviar por número de outra pessoa ou desconhecido não vira envio pela Heloísa", () => {
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "999999999999999");
    vi.stubEnv("WHATSAPP_NUMEROS_MONITORADOS", valor);
    const g = "gabriel@credios.com.br";
    expect(numeroParaEnviar("222222222222222", g)?.rotulo).toBe("Gabriel");
    expect(numeroParaEnviar(undefined, g)?.id).toBe("principal");
    expect(numeroParaEnviar("principal", g)?.id).toBe("principal");
    expect(numeroParaEnviar("111111111111111", g)).toBeNull();
    expect(numeroParaEnviar("333333333333333", g)).toBeNull();
    expect(numeroDaCaixa("333333333333333", g).id).toBe("principal"); // só leitura de tela
  });
});

describe("arquivar", () => {
  const ha = (h: number) => new Date(agora.getTime() - h * H);
  it("arquivada tira de Esperando", () => {
    expect(
      estaEsperando({ ultimaEntradaEm: ha(3), ultimaRespostaEm: null, resolvidaEm: null, arquivadaEm: ha(1) }, agora),
    ).toBe(false);
  });
  it("mensagem nova do cliente depois de arquivar: volta a esperar e sai de Arquivadas", () => {
    expect(
      estaEsperando({ ultimaEntradaEm: ha(0.5), ultimaRespostaEm: null, resolvidaEm: null, arquivadaEm: ha(1) }, agora),
    ).toBe(true);
    expect(estaArquivada({ arquivadaEm: ha(1), ultimaEntradaEm: ha(0.5) })).toBe(false);
  });
  it("arquivada enquanto o cliente não escreve", () => {
    expect(estaArquivada({ arquivadaEm: ha(1), ultimaEntradaEm: ha(3) })).toBe(true);
    expect(estaArquivada({ arquivadaEm: ha(1), ultimaEntradaEm: null })).toBe(true);
    expect(estaArquivada({ arquivadaEm: null, ultimaEntradaEm: ha(3) })).toBe(false);
  });
});

describe("registro diário na ficha (número acompanhado)", () => {
  it("o dia é o de Brasília, não o do servidor", () => {
    expect(diaEmBrasilia(new Date("2026-12-08T02:30:00Z"))).toBe("2026-12-07"); // 23:30 de 07/12
    expect(diaEmBrasilia(new Date("2026-12-08T03:00:00Z"))).toBe("2026-12-08"); // meia-noite
  });
  it("texto: uma mensagem, várias, e várias no mesmo minuto", () => {
    const a = new Date("2026-12-07T11:09:00Z"); // 08:09
    const b = new Date("2026-12-07T18:30:00Z"); // 15:30
    expect(textoEnviosDoDia(1, a, a)).toBe("1 mensagem enviada pelo número corporativo, às 08:09.");
    expect(textoEnviosDoDia(3, a, b)).toBe("3 mensagens enviadas pelo número corporativo, das 08:09 às 15:30.");
    expect(textoEnviosDoDia(2, b, b)).toBe("2 mensagens enviadas pelo número corporativo, às 15:30.");
  });
  it("uma chave por lead, número e dia", () => {
    expect(chaveRegistroDoDia("1011191852087636", "lead-1", "2026-12-07")).toBe(
      "wa-dia:1011191852087636:lead-1:2026-12-07",
    );
  });
  it("lead da conversa: em andamento antes de encerrado; do consultor antes de outro", () => {
    const leads = [
      { id: "novo-encerrado", ativo: false, consultorId: "rodrigo" },
      { id: "ativo-gabriel", ativo: true, consultorId: "gabriel" },
      { id: "ativo-rodrigo", ativo: true, consultorId: "rodrigo" },
    ];
    expect(escolherLeadDaConversa(leads, "rodrigo")?.id).toBe("ativo-rodrigo");
    expect(escolherLeadDaConversa(leads, "outro")?.id).toBe("ativo-gabriel");
    expect(escolherLeadDaConversa([leads[0]!], "outro")?.id).toBe("novo-encerrado");
    expect(escolherLeadDaConversa([], "rodrigo")).toBeNull();
  });
  it("dono do número: e-mail configurado ou o único usuário ativo com esse primeiro nome", () => {
    const usuarios = [
      { id: "g", nome: "Gabriel Marinho Meirelles", email: "gabriel@credios.com.br", ativo: true },
      { id: "r", nome: "Rodrigo Audi", email: "rodrigo@credios.com.br", ativo: true },
      { id: "x", nome: "Rodrigo Antigo", email: "antigo@credios.com.br", ativo: false },
    ];
    expect(usuarioDoNumero({ rotulo: "Rodrigo" }, null, usuarios)?.id).toBe("r");
    expect(usuarioDoNumero({ rotulo: "rodrigo" }, null, usuarios)?.id).toBe("r");
    expect(usuarioDoNumero({ rotulo: "Número 2630" }, null, usuarios)).toBeNull();
    expect(usuarioDoNumero({ rotulo: "Rodrigo" }, "gabriel@credios.com.br", usuarios)?.id).toBe("g");
    const doisRodrigos = [...usuarios, { id: "r2", nome: "Rodrigo Souza", email: "r2@credios.com.br", ativo: true }];
    expect(usuarioDoNumero({ rotulo: "Rodrigo" }, null, doisRodrigos)).toBeNull();
  });
  it("e-mail opcional na configuração, sem mudar o nome da aba", () => {
    const valor = "1011191852087636:Rodrigo:Rodrigo@Credios.com.br,998877665544332:Ana";
    expect(lerNumerosMonitorados(valor)[0]).toEqual({ id: "1011191852087636", rotulo: "Rodrigo", somenteLeitura: true });
    expect(emailDoNumero(valor, "1011191852087636")).toBe("rodrigo@credios.com.br");
    expect(emailDoNumero(valor, "998877665544332")).toBeNull();
    expect(emailDoNumero("1011191852087636:Rodrigo:nao-e-email", "1011191852087636")).toBeNull();
  });
});

describe("um agradecimento não pede resposta", () => {
  it.each(["ok", "Ok, muito obrigado! 🙏", "👍", "Perfeito, combinado"])("%s: encerra", (t) => {
    expect(ehSoCortesia(t)).toBe(true);
  });
  it.each(["Fechado!", "ok, e a taxa?", "Pode ser amanhã", ""])("%s: pede resposta", (t) => {
    expect(ehSoCortesia(t)).toBe(false);
  });
});

describe("motivoFalhaEntrega", () => {
  const meta = "131047 — Re-engagement message (more than 24 hours have passed)";
  it("a recusa das 24h sai em português; o celular só vale no número do consultor", () => {
    expect(motivoFalhaEntrega(meta)).toMatch(/24 horas.*Mande pelo celular/);
    expect(motivoFalhaEntrega(meta, true)).not.toMatch(/celular/);
    expect(motivoFalhaEntrega("131026 — x")).toBe("131026 — x");
    expect(motivoFalhaEntrega(null)).toBeNull();
  });
});
