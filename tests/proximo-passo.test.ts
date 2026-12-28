import { describe, expect, it } from "vitest";

import {
  calcularProximoPasso,
  formatarDuracaoCurta,
  type EntradaProximoPasso,
} from "@/lib/leads/proximo-passo";

const AGORA = new Date("2026-12-02T15:00:00Z");
const FIM_DO_DIA = new Date("2026-12-03T02:59:59Z");

function entrada(sobre: {
  usuario?: Partial<EntradaProximoPasso["usuario"]>;
  lead?: Partial<EntradaProximoPasso["lead"]>;
  [k: string]: unknown;
} = {}): EntradaProximoPasso {
  const { usuario, lead, ...resto } = sobre;
  return {
    agora: AGORA,
    fimDoDia: FIM_DO_DIA,
    usuario: {
      perfil: "consultor",
      ehDono: true,
      podeEditar: true,
      podeAtribuir: false,
      ehAdmin: false,
      ...usuario,
    },
    lead: {
      status: "aguardando_resposta",
      statusRotulo: "Aguardando resposta",
      encerrado: false,
      fechado: false,
      perfil: "padrao",
      produto: "CGI",
      temDono: true,
      consultorNome: "Rodrigo",
      atribuidoEm: new Date("2026-12-01T13:00:00Z"),
      temWhatsapp: true,
      ...lead,
    },
    heloisa: { conduzindo: false, mensagens: 0 },
    consultorFezContato: false,
    minutosUteisDesdeAtribuicao: null,
    minutosDesdeAtribuicao: null,
    reuniaoSemDesfecho: null,
    reuniaoFutura: null,
    cadencia: null,
    documentosNovos: 0,
    encerramento: null,
    ...resto,
  } as EntradaProximoPasso;
}

describe("calcularProximoPasso", () => {
  it("não aparece para o marketing", () => {
    const p = calcularProximoPasso(
      entrada({
        usuario: { perfil: "marketing" },
        reuniaoSemDesfecho: { quando: "terça, 10h", emAndamento: false, nivel: "atencao" },
      }),
    );
    expect(p).toBeNull();
  });

  it("sem pendência e sem cadência, o bloco não aparece", () => {
    expect(calcularProximoPasso(entrada())).toBeNull();
  });

  it("a Heloísa conduz e não há passo pendente: o dono ainda pode assumir", () => {
    const p = calcularProximoPasso(
      entrada({ heloisa: { conduzindo: true, mensagens: 2 } }),
    )!;
    expect(p.tipo).toBe("atendimento_heloisa");
    expect(p.tom).toBe("info");
    expect(p.quemAtende).toEqual({ texto: "Heloísa conduzindo · 2 mensagens", aba: "conversa" });
    expect(p.secundarias.map((a) => a.id)).toEqual(["assumir"]);
  });

  it("a Heloísa conduz, mas quem vê não é o dono: o bloco não aparece", () => {
    const p = calcularProximoPasso(
      entrada({
        usuario: { perfil: "admin", ehDono: false, ehAdmin: true },
        heloisa: { conduzindo: true, mensagens: 2 },
      }),
    );
    expect(p).toBeNull();
  });

  it("reunião sem registro vence todo o resto", () => {
    const p = calcularProximoPasso(
      entrada({
        lead: { status: "novo", statusRotulo: "Novo" },
        reuniaoSemDesfecho: { quando: "terça, 10h", emAndamento: false, nivel: "atencao" },
        documentosNovos: 3,
        cadencia: {
          passo: 1,
          total: 5,
          titulo: "Follow-up",
          tipo: "mensagem",
          venceEm: AGORA,
          temMensagem: false,
        },
      }),
    )!;
    expect(p.tipo).toBe("reuniao_sem_desfecho");
    expect(p.titulo).toBe("Como foi a reunião de terça, 10h?");
    expect(p.detalhe).toContain("fica parado até o registro");
    expect(p.acaoPrincipal?.id).toBe("registrar_reuniao");
    expect(p.secundarias).toEqual([]);
  });

  it("reunião em andamento já deixa registrar e entrar na sala; atrasada fica vermelha", () => {
    const passo = (r: Partial<{ emAndamento: boolean; nivel: string | null }>) =>
      calcularProximoPasso(
        entrada({ reuniaoSemDesfecho: { quando: "hoje, 10h", emAndamento: false, nivel: "aviso", ...r } }),
      )!;
    const durante = passo({ emAndamento: true });
    expect(durante.titulo).toBe("Reunião de hoje, 10h em andamento");
    expect(durante.secundarias.map((a) => a.id)).toEqual(["entrar_meet"]);
    expect(passo({ nivel: "aviso" }).tom).toBe("acao");
    expect(passo({ nivel: "urgente" }).tom).toBe("atraso");
    // Reunião antiga: sem ameaça de congelar.
    expect(passo({ nivel: null }).detalhe).toBeNull();
  });

  describe("primeiro contato", () => {
    const novo = { status: "novo", statusRotulo: "Novo" };

    it("novo com dono e sem contato do consultor: prazo de 30 min", () => {
      const p = calcularProximoPasso(
        entrada({
          lead: novo,
          minutosUteisDesdeAtribuicao: 18,
          minutosDesdeAtribuicao: 18,
        }),
      )!;
      expect(p.tipo).toBe("primeiro_contato");
      expect(p.tom).toBe("acao");
      expect(p.prazo).toBe("vence em 12 min");
      expect(p.acaoPrincipal).toEqual({
        id: "whatsapp_registrar",
        rotulo: "Abrir WhatsApp e registrar contato",
      });
    });

    it("Perfil A: prazo de 15 min", () => {
      const p = calcularProximoPasso(
        entrada({
          lead: { ...novo, perfil: "A1" },
          minutosUteisDesdeAtribuicao: 5,
          minutosDesdeAtribuicao: 5,
        }),
      )!;
      expect(p.prazo).toBe("vence em 10 min");
    });

    it("prazo estourado vira tom de atraso e conta o tempo corrido", () => {
      const p = calcularProximoPasso(
        entrada({
          lead: novo,
          minutosUteisDesdeAtribuicao: 45,
          minutosDesdeAtribuicao: 40,
        }),
      )!;
      expect(p.tom).toBe("atraso");
      expect(p.prazo).toBe("atrasado há 40 min");
    });

    it("depois que o consultor fez contato, não cobra mais o primeiro contato", () => {
      const p = calcularProximoPasso(
        entrada({ lead: novo, consultorFezContato: true, minutosUteisDesdeAtribuicao: 90 }),
      );
      expect(p).toBeNull();
    });

    it("diz que a Heloísa conduz, com o número de mensagens, e leva à aba Conversa", () => {
      const p = calcularProximoPasso(
        entrada({
          lead: novo,
          heloisa: { conduzindo: true, mensagens: 4 },
          minutosUteisDesdeAtribuicao: 3,
        }),
      )!;
      expect(p.quemAtende).toEqual({ texto: "Heloísa conduzindo · 4 mensagens", aba: "conversa" });
      expect(p.secundarias.map((a) => a.id)).toContain("assumir");
    });

    it("sem a Heloísa, diz com quem o lead está desde quando", () => {
      const p = calcularProximoPasso(entrada({ lead: novo, minutosUteisDesdeAtribuicao: 3 }))!;
      expect(p.quemAtende?.texto).toMatch(/^Com Rodrigo desde \d{2}\/\d{2}$/);
      expect(p.quemAtende?.aba).toBeNull();
    });

    it("sem WhatsApp não oferece a ação de abrir a conversa", () => {
      const p = calcularProximoPasso(
        entrada({ lead: { ...novo, temWhatsapp: false }, minutosUteisDesdeAtribuicao: 3 }),
      )!;
      expect(p.acaoPrincipal).toBeNull();
      expect(p.menu.map((a) => a.id)).not.toContain("whatsapp_sem_mensagem");
    });

    it("lead novo sem dono: informa e só quem atribui vê a ação", () => {
      const semDono = { ...novo, temDono: false, consultorNome: null, atribuidoEm: null };
      const podeAtribuir = calcularProximoPasso(
        entrada({ lead: semDono, usuario: { perfil: "admin", ehAdmin: true, podeAtribuir: true } }),
      )!;
      expect(podeAtribuir.tipo).toBe("sem_dono");
      expect(podeAtribuir.tom).toBe("info");
      expect(podeAtribuir.secundarias.map((a) => a.id)).toEqual(["atribuir"]);

      const outro = calcularProximoPasso(entrada({ lead: semDono }))!;
      expect(outro.secundarias).toEqual([]);
    });

    it("admin ou gerente em lead de outra pessoa: tom informativo e sem ação", () => {
      const p = calcularProximoPasso(
        entrada({
          usuario: { perfil: "admin", ehDono: false, ehAdmin: true },
          lead: novo,
          minutosUteisDesdeAtribuicao: 50,
          minutosDesdeAtribuicao: 50,
        }),
      )!;
      expect(p.tipo).toBe("primeiro_contato");
      expect(p.tom).toBe("info");
      expect(p.prazo).toBe("atrasado há 50 min");
      expect(p.acaoPrincipal).toBeNull();
      expect(p.secundarias).toEqual([]);
      expect(p.menu).toEqual([]);
    });
  });

  describe("passo da cadência", () => {
    const base = {
      passo: 1,
      total: 5,
      titulo: "Follow-up",
      venceEm: AGORA,
      temMensagem: false,
    };

    it("passo de mensagem de hoje: abre o WhatsApp e registra", () => {
      const p = calcularProximoPasso(entrada({ cadencia: { ...base, tipo: "mensagem" } }))!;
      expect(p.tipo).toBe("cadencia");
      expect(p.tom).toBe("acao");
      expect(p.titulo).toBe("Passo 2 de 5 · Follow-up");
      expect(p.prazo).toBe("hoje");
      expect(p.acaoPrincipal?.id).toBe("whatsapp_registrar");
      expect(p.menu.map((a) => a.id)).toEqual(["adiar", "pular", "whatsapp_sem_mensagem", "ver_mensagem"]);
      expect(p.cadencia).toEqual({ tipo: "mensagem", passo: 1, total: 5, temMensagem: true });
    });

    it("passo atrasado vira tom de atraso e conta os dias", () => {
      const venceEm = new Date(AGORA.getTime() - 3 * 86_400_000 - 3_600_000);
      const p = calcularProximoPasso(entrada({ cadencia: { ...base, tipo: "mensagem", venceEm } }))!;
      expect(p.tom).toBe("atraso");
      expect(p.prazo).toBe("3 dias de atraso");
    });

    it("passo que vence amanhã ainda não aparece", () => {
      const amanha = new Date(FIM_DO_DIA.getTime() + 3_600_000);
      const p = calcularProximoPasso(entrada({ cadencia: { ...base, tipo: "mensagem", venceEm: amanha } }));
      expect(p).toBeNull();
    });

    it("passo de ligação: atendeu / não atendeu", () => {
      const p = calcularProximoPasso(
        entrada({ cadencia: { ...base, tipo: "ligacao", temMensagem: true } }),
      )!;
      expect(p.titulo).toBe("Passo 2 de 5 · ligação");
      expect(p.acaoPrincipal?.id).toBe("ligacao_atendeu");
      expect(p.secundarias[0]).toEqual({
        id: "ligacao_nao_atendeu",
        rotulo: "Não atendeu — mandar mensagem",
      });
    });

    it("decisão de fim de cadência: sem botão principal, manter ou encerrar", () => {
      const p = calcularProximoPasso(entrada({ cadencia: { ...base, passo: 4, tipo: "decisao" } }))!;
      expect(p.acaoPrincipal).toBeNull();
      expect(p.secundarias.map((a) => a.id)).toEqual(["decisao_manter", "decisao_encerrar"]);
    });

    it("lead de outra pessoa vê o passo, mas sem ação", () => {
      const p = calcularProximoPasso(
        entrada({
          usuario: { perfil: "gerente", ehDono: false },
          cadencia: { ...base, tipo: "mensagem" },
        }),
      )!;
      expect(p.tom).toBe("info");
      expect(p.acaoPrincipal).toBeNull();
      expect(p.secundarias).toEqual([]);
    });
  });

  it("documentos novos: ver e dar retorno", () => {
    const um = calcularProximoPasso(entrada({ documentosNovos: 1 }))!;
    expect(um.titulo).toBe("1 documento novo");
    const tres = calcularProximoPasso(entrada({ documentosNovos: 3 }))!;
    expect(tres.titulo).toBe("3 documentos novos");
    expect(tres.acaoPrincipal?.id).toBe("ver_documentos");
    expect(tres.secundarias.map((a) => a.id)).toEqual(["revisei"]);
  });

  it("reunião futura: entrar no Meet só se houver link", () => {
    const com = calcularProximoPasso(
      entrada({ reuniaoFutura: { quando: "terça, 10:00", temLink: true } }),
    )!;
    expect(com.tipo).toBe("reuniao_futura");
    expect(com.titulo).toBe("Reunião terça, 10:00");
    expect(com.acaoPrincipal?.id).toBe("entrar_meet");
    expect(com.secundarias.map((x) => x.id)).toEqual(["reuniao_aconteceu", "mudar_horario"]);
    const sem = calcularProximoPasso(
      entrada({ reuniaoFutura: { quando: "terça, 10:00", temLink: false } }),
    )!;
    expect(sem.acaoPrincipal).toBeNull();
  });

  it("reunião futura: a gestão também corrige; quem não edita só vê", () => {
    const reuniaoFutura = { quando: "terça, 10:00", temLink: true };
    const usuario = { perfil: "admin", ehDono: false, podeEditar: true, podeAtribuir: true, ehAdmin: true } as const;
    const gestao = calcularProximoPasso(entrada({ usuario, reuniaoFutura }))!;
    expect(gestao.acaoPrincipal).toBeNull();
    expect(gestao.secundarias.map((x) => x.id)).toEqual(["reuniao_aconteceu", "mudar_horario"]);
    const outro = calcularProximoPasso(
      entrada({ usuario: { ...usuario, perfil: "consultor", podeEditar: false, ehAdmin: false }, reuniaoFutura }),
    )!;
    expect(outro.secundarias).toEqual([]);
  });

  it("reunião em andamento: dá para mudar o horário pelo menu", () => {
    const p = calcularProximoPasso(
      entrada({ reuniaoSemDesfecho: { quando: "hoje às 8h", emAndamento: true, nivel: "aviso" } }),
    )!;
    expect(p.acaoPrincipal?.id).toBe("registrar_reuniao");
    expect(p.menu.map((x) => x.id)).toEqual(["mudar_horario"]);
  });

  it("documentos novos vêm antes de reunião futura; cadência antes de documentos", () => {
    const docs = calcularProximoPasso(
      entrada({
        documentosNovos: 2,
        reuniaoFutura: { quando: "terça, 10:00", temLink: true },
      }),
    )!;
    expect(docs.tipo).toBe("documentos_novos");
    const cad = calcularProximoPasso(
      entrada({
        documentosNovos: 2,
        cadencia: {
          passo: 0,
          total: 3,
          titulo: "Primeiro retorno",
          tipo: "mensagem",
          venceEm: AGORA,
          temMensagem: false,
        },
      }),
    )!;
    expect(cad.tipo).toBe("cadencia");
  });

  it("cliente escreveu por último: abrir a conversa vem antes da tarefa do dia", () => {
    const p = calcularProximoPasso(
      entrada({
        consultorFezContato: true,
        esperandoDesde: new Date("2026-12-02T12:00:00Z"),
        cadencia: {
          passo: 1, total: 3, titulo: "Retomar", tipo: "mensagem", temMensagem: true,
          venceEm: new Date("2026-12-02T12:00:00Z"),
        },
      }),
    );
    expect(p).toMatchObject({ tipo: "respondeu", titulo: "O cliente respondeu há 3 horas" });
    expect(p?.secundarias.map((a) => a.id)).toContain("ja_respondi");
  });

  it("cliente novo que escreveu: primeiro contato no prazo; depois que envelhece, responder", () => {
    const base = entrada({ esperandoDesde: new Date("2026-12-02T12:00:00Z") });
    const novo = { ...base.lead, status: "novo" };
    expect(calcularProximoPasso({ ...base, lead: novo })?.tipo).toBe("primeiro_contato");
    const antigo = { ...novo, atribuidoEm: new Date("2026-11-23T13:00:00Z") };
    expect(calcularProximoPasso({ ...base, lead: antigo })?.tipo).toBe("respondeu");
    // Sem dono, o primeiro passo continua sendo escolher quem atende.
    expect(calcularProximoPasso({ ...base, lead: { ...antigo, temDono: false } })?.tipo).toBe("sem_dono");
  });

  it("análise sem notícia: Dar notícia", () => {
    const p = calcularProximoPasso(
      entrada({
        consultorFezContato: true,
        lead: { status: "em_negociacao", statusRotulo: "Em negociação" },
        diasSemNoticia: 6,
      }),
    );
    expect(p?.tipo).toBe("dar_noticia");
    expect(p?.prazo).toBe("sem contato há 6 dias");
  });

  describe("encerrado", () => {
    const perdido = {
      lead: { status: "perdido", statusRotulo: "Perdido", encerrado: true },
      encerramento: { motivo: "Já fechou com concorrente", por: "Rodrigo", quando: "28/11" },
    };

    it("mostra motivo, quem e quando, com Reabrir", () => {
      const p = calcularProximoPasso(entrada(perdido))!;
      expect(p.tipo).toBe("encerrado");
      expect(p.tom).toBe("info");
      expect(p.titulo).toBe("Perdido · Já fechou com concorrente");
      expect(p.prazo).toBe("por Rodrigo · 28/11");
      expect(p.secundarias.map((a) => a.id)).toEqual(["reabrir"]);
    });

    it("encerrado não cobra desfecho, cadência nem documentos", () => {
      const p = calcularProximoPasso(
        entrada({ ...perdido, documentosNovos: 2, reuniaoSemDesfecho: { quando: "terça, 10h", emAndamento: false, nivel: "atencao" } }),
      )!;
      expect(p.tipo).toBe("encerrado");
    });

    it("fechado: só o admin reabre", () => {
      const fechado = {
        lead: { status: "fechado", statusRotulo: "Fechado", encerrado: true, fechado: true },
        encerramento: { motivo: null, por: null, quando: null },
      };
      const consultor = calcularProximoPasso(entrada(fechado))!;
      expect(consultor.titulo).toBe("Fechado");
      expect(consultor.secundarias).toEqual([]);
      const admin = calcularProximoPasso(
        entrada({ ...fechado, usuario: { perfil: "admin", ehAdmin: true } }),
      )!;
      expect(admin.secundarias.map((a) => a.id)).toEqual(["reabrir"]);
    });
  });

  describe("condomínio", () => {
    it("oferece a simulação do fundo nas etapas iniciais", () => {
      const p = calcularProximoPasso(
        entrada({
          lead: { produto: "CONDOMINIO", status: "novo", statusRotulo: "Novo" },
          minutosUteisDesdeAtribuicao: 5,
        }),
      )!;
      expect(p.secundarias.map((a) => a.id)).toContain("simulacao_fundo");
      // Condomínio não tem Heloísa: nada de "Assumi o atendimento".
      expect(p.secundarias.map((a) => a.id)).not.toContain("assumir");
    });

    it("não oferece depois da reunião", () => {
      const p = calcularProximoPasso(
        entrada({
          lead: { produto: "CONDOMINIO", status: "em_negociacao", statusRotulo: "Em negociação" },
          documentosNovos: 1,
        }),
      )!;
      expect(p.secundarias.map((a) => a.id)).not.toContain("simulacao_fundo");
    });
  });
});

describe("formatarDuracaoCurta", () => {
  it("escolhe a unidade pelo tamanho", () => {
    expect(formatarDuracaoCurta(40)).toBe("40 min");
    expect(formatarDuracaoCurta(60)).toBe("1 hora");
    expect(formatarDuracaoCurta(180)).toBe("3 horas");
    expect(formatarDuracaoCurta(60 * 24 * 3)).toBe("3 dias");
  });

  describe("cliente esperando o contato combinado", () => {
    const promessa = {
      para: new Date("2026-12-02T18:00:00Z"),
      pedida: false,
      dita: true,
      motivo: "pediu_pessoa",
      assunto: "Quer saber se dá para incluir a filha",
    };

    it("vem antes de tudo e diz até quando", () => {
      const p = calcularProximoPasso(entrada({ promessa, reuniaoSemDesfecho: { quando: "terça, 10h", emAndamento: false, nivel: "atencao" } }));
      expect(p).toMatchObject({
        tipo: "promessa",
        tom: "acao",
        titulo: "Cliente espera o seu contato hoje até as 15h",
        detalhe: "Pediu para falar com uma pessoa · Quer saber se dá para incluir a filha",
        acaoPrincipal: { id: "whatsapp_sem_mensagem" },
      });
      expect(p!.menu.map((a) => a.id)).toEqual(["ligacao_nao_atendeu", "nao_vamos_seguir"]);
    });

    it("passou da hora: vermelho", () => {
      const p = calcularProximoPasso(entrada({ promessa: { ...promessa, para: new Date("2026-12-02T14:00:00Z") } }));
      expect(p).toMatchObject({ tom: "atraso", titulo: "Cliente esperando desde as 11h" });
    });

    it("lead encerrado que voltou a escrever também aparece, sem 'Não vamos seguir'", () => {
      const p = calcularProximoPasso(
        entrada({ promessa: { ...promessa, motivo: "voltou_a_escrever" }, lead: { encerrado: true, status: "perdido" } }),
      );
      expect(p!.tipo).toBe("promessa");
      expect(p!.menu.map((a) => a.id)).toEqual(["ligacao_nao_atendeu"]);
    });

    it("quem não é o dono só lê", () => {
      const p = calcularProximoPasso(entrada({ promessa, usuario: { ehDono: false } }));
      expect(p).toMatchObject({ acaoPrincipal: null, secundarias: [], menu: [] });
    });
  });
});
