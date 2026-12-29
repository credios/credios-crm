import { describe, expect, it } from "vitest";

import { diaDeReuniao } from "@/lib/calendar/disponibilidade";
import { buildLeadContext, normalizarTurno, RESPOSTA_SCHEMA } from "@/lib/whatsapp/heloisa";

describe("normalizarTurno", () => {
  const completo = {
    resposta: "Perfeito! E o imóvel está no seu nome?",
    silenciar: false,
    qualificacao: {
      objetivo: "quitar dívidas",
      titularidade: null,
      tem_imovel_garantia: "sim",
      imovel_regularizado: null,
      pendencia_juridica: null,
      pendencia_bloqueante: null,
      urgencia: null,
      classe_imovel: "terreno_em_condominio",
      imovel_financiado: null,
      valor_credito_reais: 350000,
      valor_imovel_reais: null,
      saldo_devedor_reais: null,
    },
    encerrar: false,
    agendar: null,
    cancelar: false,
    sinais: ["precisa_consultor", "sinal_inventado"],
    nota_consultor: "Quer saber da parcela.",
    pedir_documentos: "link",
    ofereceu_documentos: true,
    anexar_link_reuniao: false,
  };

  it("lê o JSON da saída estruturada; null vira 'não informado'", () => {
    const t = normalizarTurno(JSON.stringify(completo));
    expect(t.resposta).toBe(completo.resposta);
    expect(t.qualificacao).toEqual({
      objetivo: "quitar dívidas",
      tem_imovel_garantia: "sim",
      classe_imovel: "terreno_em_condominio",
      valor_credito_reais: 350000,
    });
    expect(t.sinais).toEqual(["precisa_consultor"]); // sinal fora da lista é descartado
    expect(t.notaConsultor).toBe("Quer saber da parcela.");
    expect(t.pedirDocumentos).toBe("link");
    expect(t.ofereceuDocumentos).toBe(true);
  });

  it("dívida com a loteadora: só entra quando o cliente respondeu", () => {
    const com = (divida_loteadora: string) =>
      normalizarTurno(
        JSON.stringify({ ...completo, qualificacao: { ...completo.qualificacao, divida_loteadora } }),
      ).qualificacao.divida_loteadora;
    expect(com("sim")).toBe("sim");
    expect(com("nao_sei")).toBe("nao_sei");
    expect(com("nao_informado")).toBeUndefined();
  });

  it("valor inválido não entra na qualificação", () => {
    const t = normalizarTurno(
      JSON.stringify({ ...completo, qualificacao: { ...completo.qualificacao, urgencia: "ontem", valor_credito_reais: -5 } }),
    );
    expect(t.qualificacao.urgencia).toBeUndefined();
    expect(t.qualificacao.valor_credito_reais).toBeUndefined();
  });

  it("resposta vazia sem sinal = silêncio", () => {
    const t = normalizarTurno(JSON.stringify({ ...completo, resposta: "", sinais: [], pedir_documentos: "nao" }));
    expect(t.silenciar).toBe(true);
  });

  it("texto que não é JSON vira a própria resposta (nunca lança)", () => {
    const t = normalizarTurno("Oi! Tudo bem?");
    expect(t.resposta).toBe("Oi! Tudo bem?");
    expect(t.sinais).toEqual([]);
  });

  it("agendar só com ISO preenchido", () => {
    expect(normalizarTurno(JSON.stringify({ ...completo, agendar: { inicio: "" } })).agendar).toBeNull();
    expect(
      normalizarTurno(JSON.stringify({ ...completo, agendar: { inicio: "2026-12-01T10:00:00-03:00" } }))
        .agendar,
    ).toEqual({ inicio: "2026-12-01T10:00:00-03:00" });
  });
});

describe("crédito mínimo na resposta da IA", () => {
  const ler = (o: Record<string, unknown>) => normalizarTurno(JSON.stringify({ resposta: "ok", ...o }));

  it("lê aceita e recusa; o resto é nada", () => {
    expect(ler({ minimo_credito: "aceita" }).respostaAoMinimo).toBe("aceita");
    expect(ler({ minimo_credito: "nao_se_aplica" }).respostaAoMinimo).toBeNull();
    expect(ler({}).respostaAoMinimo).toBeNull();
  });

  it("recusa com texto vazio não é silêncio: o sistema se despede", () => {
    const t = ler({ minimo_credito: "recusa", resposta: "" });
    expect(t).toMatchObject({ respostaAoMinimo: "recusa", silenciar: false });
  });
});

describe("RESPOSTA_SCHEMA", () => {
  it("todo campo é obrigatório e nada extra é aceito (exigência da saída estruturada)", () => {
    expect([...RESPOSTA_SCHEMA.required].sort()).toEqual(Object.keys(RESPOSTA_SCHEMA.properties).sort());
    const q = RESPOSTA_SCHEMA.properties.qualificacao;
    expect([...q.required].sort()).toEqual(Object.keys(q.properties).sort());
    expect(RESPOSTA_SCHEMA.additionalProperties).toBe(false);
    expect(q.additionalProperties).toBe(false);
  });
});

describe("buildLeadContext", () => {
  // Lead mínimo: só os campos que o contexto lê.
  const lead = (over: Record<string, unknown> = {}) =>
    ({
      nome: "Ana Souza",
      cidade: "Blumenau",
      valorCreditoCentavos: 25_000_000,
      valorImovelCentavos: 80_000_000,
      tipoImovel: "Terreno",
      situacaoImovel: "Quitado",
      ...over,
    }) as unknown as Parameters<typeof buildLeadContext>[0];

  it("mostra o que falta confirmar na fase de qualificação", () => {
    const c = buildLeadContext(lead(), { faltando: ["se o terreno fica dentro de um condomínio"] });
    expect(c).toContain("Ainda falta confirmar: se o terreno fica dentro de um condomínio");
    expect(c).toMatch(/Valor do imóvel informado: R\$\s800\.000,00/);
  });

  it("mínimo em aberto e prazos pela idade só aparecem quando existem", () => {
    expect(buildLeadContext(lead(), {})).not.toMatch(/já ouviu que o mínimo|80 anos/);
    const c = buildLeadContext(lead(), { minimoEmAberto: 50_000, prazosPelaIdade: [60] });
    expect(c).toMatch(/Ele falou em R\$\s50\.000,00 de crédito e já ouviu que o mínimo é R\$ 100 mil/);
    expect(c).toContain("Prazos possíveis para ele: 60 meses");
    expect(buildLeadContext(lead(), { prazosPelaIdade: [] })).toContain("nenhum dos nossos prazos de simulação cabe");
  });

  it("pós-qualificação: sem contato do consultor, avisa quando a reunião é agora", () => {
    const c = buildLeadContext(lead(), {
      faltando: ["valor do crédito"],
      posQualificacao: {
        consultorNome: "Rodrigo Silva",
        reuniao: { rotulo: "segunda-feira, 30/11 10:00", agoraEhAHora: true },
        statusLabel: "Reunião agendada",
      },
    });
    expect(c).toContain("PÓS-QUALIFICAÇÃO");
    expect(c).toContain("Rodrigo");
    expect(c).toContain("É AGORA");
    expect(c).toContain("ainda não registrou contato");
    expect(c).not.toContain("Ainda falta confirmar"); // não reabre o roteiro
  });
});

describe("diaDeReuniao", () => {
  it("pula feriado nacional (a agenda já ofereceu Finados)", () => {
    expect(diaDeReuniao("2026-11-02")).toBe(false); // Finados, segunda
    expect(diaDeReuniao("2026-12-25")).toBe(false); // Natal, sexta
  });
  it("dia útil comum e fim de semana", () => {
    expect(diaDeReuniao("2026-11-03")).toBe(true);
    expect(diaDeReuniao("2026-11-28")).toBe(false); // sábado
  });
});

describe("estado civil e reunião do site", () => {
  const lead = { nome: "Ana Souza" } as Parameters<typeof buildLeadContext>[0];

  it("estado civil informado entra no turno; 'nao_informado' não", () => {
    expect(normalizarTurno(JSON.stringify({ resposta: "ok", estado_civil_informado: "uniao_estavel" })).estadoCivilInformado).toBe("uniao_estavel");
    expect(normalizarTurno(JSON.stringify({ resposta: "ok", estado_civil_informado: "nao_informado" })).estadoCivilInformado).toBeNull();
  });

  it("contexto: reunião já marcada, companheiro citado e PDF sem anúncio", () => {
    const ctx = buildLeadContext(lead, {
      reuniaoMarcada: { consultor: "Rodrigo Silva", rotulo: "quinta, 03/12, 15:00" },
      conjugeCitado: "Bruna Lima",
      simulacao: "enviando_agora",
    });
    expect(ctx).toMatch(/JÁ marcou pelo site.*Rodrigo em quinta/);
    expect(ctx).toMatch(/união estável/);
    expect(ctx).toMatch(/NÃO fale da simulação/);
  });
});
