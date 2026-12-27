import { describe, expect, it } from "vitest";

import { CADENCIAS_PADRAO } from "@/lib/cadencia/padrao";
import { mensagemCumpreTarefa } from "@/lib/cadencia/tipos";
import { motivoParaSegurar, pendenciasDoTexto } from "@/lib/leads/mensagem-pronta";
import { CATALOGO, porCodigo, SITUACOES, type CodigoMensagem } from "@/lib/mensagens/catalogo";
import { INATIVAS, TEXTOS } from "@/lib/mensagens/catalogo-textos";
import {
  ehSugeridaPeloCrm,
  mensagemDaAcao,
  sugerirMensagem,
  type FatosDaSugestao,
} from "@/lib/mensagens/sugestao";
import { motivoParaNaoExcluir, usosDaMensagem } from "@/lib/mensagens/usos";
import { renderTemplate, SAMPLE_CONDOMINIO, SAMPLE_LEAD, VARIAVEIS } from "@/lib/templates";

const id = (c: CodigoMensagem) => porCodigo(c).id;

function fatos(sobre: Partial<FatosDaSugestao> = {}): FatosDaSugestao {
  return {
    produto: "CGI",
    status: "conversa_inicial",
    encerrado: false,
    consultorFalou: true,
    conversouComHeloisa: true,
    reuniaoSemDesfecho: false,
    promessa: null,
    clienteEsperando: false,
    faltouReuniao: false,
    reuniaoFutura: null,
    diasSemContato: 2,
    contatoNaEtapa: true,
    tarefa: null,
    ...sobre,
  };
}
const sugerida = (sobre: Partial<FatosDaSugestao>) => sugerirMensagem(fatos(sobre))?.mensagemId;
const tarefa = (tipo: "mensagem" | "ligacao" | "decisao", c: CodigoMensagem | null, atrasoDias = 0) => ({
  tipo,
  templateId: c && id(c),
  atrasoDias,
});

describe("sugerida agora", () => {
  it("reunião sem registro: sem texto, e diz para registrar", () => {
    const s = sugerirMensagem(fatos({ reuniaoSemDesfecho: true, tarefa: tarefa("mensagem", "19") }));
    expect(s).toMatchObject({ mensagemId: null });
    expect(s?.motivo).toMatch(/reunião/);
  });

  it("primeiro contato: 1 para quem conversou com a Heloísa, 2 para quem não", () => {
    expect(sugerida({ consultorFalou: false, status: "novo" })).toBe(id("1"));
    expect(sugerida({ consultorFalou: false, status: "novo", conversouComHeloisa: false })).toBe(id("2"));
    expect(
      sugerida({
        consultorFalou: false,
        conversouComHeloisa: false,
        status: "reuniao_agendada",
        reuniaoFutura: { hoje: false },
      }),
    ).toBe(id("5"));
  });

  it("contato combinado: a 1 só quando ele espera o primeiro contato", () => {
    const novo = { consultorFalou: false, status: "novo" };
    expect(sugerida({ ...novo, promessa: { retoma: true } })).toBe(id("1"));
    expect(sugerida({ ...novo, promessa: { retoma: false } })).toBeNull();
    expect(sugerida({ promessa: { retoma: true } })).toBeNull();
  });

  it("cliente escreveu por último: sem texto, abre em Dúvidas", () => {
    expect(sugerirMensagem(fatos({ clienteEsperando: true }))).toMatchObject({
      mensagemId: null,
      abrirEm: "duvidas",
    });
  });

  it("reunião: 7 para quem faltou, 6 no dia; marcada para depois não sugere", () => {
    expect(sugerida({ faltouReuniao: true })).toBe(id("7"));
    expect(sugerida({ status: "reuniao_agendada", reuniaoFutura: { hoje: true } })).toBe(id("6"));
    expect(sugerida({ status: "reuniao_agendada", reuniaoFutura: { hoje: false } })).toBeUndefined();
  });

  it("análise e negociação: 13 na entrada, 14 depois de 5 dias, nada no meio", () => {
    expect(sugerida({ status: "aguardando_cadastro", contatoNaEtapa: false, diasSemContato: 1 })).toBe(id("13"));
    expect(sugerida({ status: "aguardando_cadastro", diasSemContato: 5 })).toBe(id("14"));
    expect(sugerida({ status: "em_negociacao", diasSemContato: 9 })).toBe(id("14"));
    expect(sugerida({ status: "em_negociacao", diasSemContato: 2 })).toBeUndefined();
  });

  it("tarefa: a mensagem dela; parada ou sem contato há 15 dias, a que retoma", () => {
    expect(sugerida({ tarefa: tarefa("mensagem", "9"), diasSemContato: 3 })).toBe(id("9"));
    expect(sugerida({ tarefa: tarefa("mensagem", "9", 7), diasSemContato: 7 })).toBe(id("19"));
    expect(sugerida({ tarefa: tarefa("mensagem", "9", 9), diasSemContato: 1 })).toBe(id("9"));
    // Recomeço da fila: a tarefa vence hoje, mas o último contato foi há meses.
    expect(sugerida({ tarefa: tarefa("mensagem", "9"), diasSemContato: 100 })).toBe(id("19"));
    expect(sugerida({ tarefa: null, diasSemContato: 100 })).toBeUndefined();
  });

  it("encerrado: nada", () => {
    expect(sugerirMensagem(fatos({ encerrado: true, clienteEsperando: true }))).toBeNull();
  });

  it("condomínio nunca recebe mensagem do CGI", () => {
    const etapas = ["novo", "conversa_inicial", "aguardando_documentacao", "aguardando_cadastro", "em_negociacao"];
    const doCondominio = new Set(CATALOGO.filter((m) => m.produto === "CONDOMINIO").map((m) => m.id));
    for (const status of etapas)
      for (const consultorFalou of [true, false])
        for (const faltouReuniao of [true, false])
          for (const diasSemContato of [0, 6, 100])
            for (const t of [null, tarefa("mensagem", "C1", 8)]) {
              const s = sugerida({
                produto: "CONDOMINIO",
                status,
                consultorFalou,
                faltouReuniao,
                diasSemContato,
                contatoNaEtapa: false,
                tarefa: t,
              });
              if (s) expect(doCondominio.has(s)).toBe(true);
            }
    expect(sugerida({ produto: "CONDOMINIO", status: "novo", consultorFalou: false })).toBe(id("C1"));
  });
});

describe("a mensagem de cada botão", () => {
  const base = { produto: "CGI", sugestao: null, tarefaId: null };
  it("ligação: a de apoio, ou a que retoma para quem sumiu há tempo", () => {
    expect(mensagemDaAcao({ ...base, acao: "ligacao", tarefaId: id("4"), sugestao: { mensagemId: id("4") } })).toBe(id("4"));
    expect(mensagemDaAcao({ ...base, acao: "ligacao", tarefaId: id("4"), sugestao: { mensagemId: id("1") } })).toBe(id("4"));
    expect(mensagemDaAcao({ ...base, acao: "ligacao", tarefaId: id("4"), sugestao: { mensagemId: id("19") } })).toBe(id("19"));
  });
  it("ligação para quem faltou à reunião: o texto que fala da reunião", () => {
    expect(mensagemDaAcao({ ...base, acao: "ligacao", tarefaId: id("4"), sugestao: { mensagemId: id("7") } })).toBe(id("7"));
  });
  it("decidir: só a despedida da tarefa", () => {
    expect(mensagemDaAcao({ ...base, acao: "decisao", tarefaId: id("20"), sugestao: { mensagemId: id("19") } })).toBe(id("20"));
  });
  it("contato combinado: a 1 ou nenhuma", () => {
    expect(mensagemDaAcao({ ...base, acao: "promessa", sugestao: { mensagemId: id("1") } })).toBe(id("1"));
    expect(mensagemDaAcao({ ...base, acao: "promessa", sugestao: { mensagemId: id("14") } })).toBeNull();
  });
  it("sem sugestão, vale a da tarefa ou a padrão", () => {
    expect(mensagemDaAcao({ ...base, acao: "mensagem", tarefaId: id("4") })).toBe(id("4"));
    expect(mensagemDaAcao({ ...base, acao: "primeiro_contato" })).toBe(id("2"));
  });
  it("quando a regra manda ler a conversa, nenhum botão traz texto pronto", () => {
    const sugestao = sugerirMensagem(fatos({ clienteEsperando: true }));
    expect(sugestao?.mensagemId).toBeNull();
    for (const acao of ["primeiro_contato", "mensagem", "ligacao", "decisao", "retomar"] as const)
      expect(mensagemDaAcao({ ...base, acao, tarefaId: id("4"), sugestao })).toBeNull();
  });
});

describe("os 36 textos", () => {
  it("cada item do catálogo tem texto, id único e situação que existe", () => {
    expect(CATALOGO).toHaveLength(36);
    expect(new Set(CATALOGO.map((c) => c.id)).size).toBe(36);
    expect(Object.keys(TEXTOS).sort()).toEqual(CATALOGO.map((c) => c.codigo).sort());
    for (const c of CATALOGO) expect(SITUACOES.some((s) => s.id === c.situacao)).toBe(true);
    expect(INATIVAS).toEqual(["R1", "R2"]);
  });

  it("nenhuma variável desconhecida, e toda variável usada está no editor", () => {
    const conhecidas = new Set(VARIAVEIS.map((v) => v.chave));
    for (const c of CATALOGO) {
      const texto = renderTemplate(
        TEXTOS[c.codigo],
        c.produto === "CONDOMINIO" ? SAMPLE_CONDOMINIO : SAMPLE_LEAD,
        { agenda: "https://x", docs: "https://y" },
      );
      expect(motivoParaSegurar(texto, true), c.nome).toBeNull();
      for (const [, v] of TEXTOS[c.codigo].matchAll(/\{\{(\w+)\}\}/g)) {
        expect(conhecidas.has(v!), `${c.nome}: ${v}`).toBe(true);
      }
    }
  });

  it("condomínio não cita quem financia nem fala como intermediário", () => {
    for (const c of CATALOGO.filter((m) => m.produto === "CONDOMINIO")) {
      expect(TEXTOS[c.codigo], c.nome).not.toMatch(/fundo próprio|fidc|musashi|banco|instituiç|parceir/i);
    }
  });

  it("primeiro contato sai sem nada a completar", () => {
    for (const c of ["1", "2", "5", "7", "C1"] as const) {
      const vars = c === "C1" ? SAMPLE_CONDOMINIO : SAMPLE_LEAD;
      expect(pendenciasDoTexto(renderTemplate(TEXTOS[c], vars, { agenda: "a", docs: "b" }))).toEqual([]);
    }
  });
});

describe("as cadências novas", () => {
  it("no máximo 3 tarefas, a última mais longe e sempre de decidir", () => {
    expect(CADENCIAS_PADRAO.map((c) => c.passos.map((p) => p.deltaDias))).toEqual([
      [1, 3, 7],
      [2, 4, 7],
      [1, 3, 7],
      [0, 2, 5],
    ]);
    for (const c of CADENCIAS_PADRAO) {
      expect(c.passos.at(-1)!.tipo).toBe("decisao");
      expect(c.passos.filter((p) => p.tipo === "decisao")).toHaveLength(1);
      for (const p of c.passos) {
        if (p.tipo === "mensagem") expect(p.templateId).toBeTruthy();
        if (p.templateId) {
          expect(CATALOGO.find((m) => m.id === p.templateId)?.produto).toBe(c.produto);
        }
      }
    }
  });

  it("a mensagem que o CRM troca pela da tarefa também a conclui; decidir nunca", () => {
    const docs = CADENCIAS_PADRAO[2]!.passos;
    const eq = [id("19")];
    expect(mensagemCumpreTarefa(docs[0], id("9"), eq)).toBe(true);
    expect(mensagemCumpreTarefa(docs[0], id("19"), eq)).toBe(true);
    expect(mensagemCumpreTarefa(docs[0], id("12"), eq)).toBe(false);
    expect(mensagemCumpreTarefa(docs[2], id("20"), eq)).toBe(false);
  });
});

describe("onde cada mensagem é usada", () => {
  const cadencias = CADENCIAS_PADRAO.map((c) => ({ ...c, ativa: true }));
  const nome = (s: string) => s;
  it("lista a etapa e a tarefa", () => {
    expect(usosDaMensagem(id("19"), cadencias)).toEqual([
      { status: "aguardando_resposta", tarefa: 2, ligada: true },
      { status: "conversa_inicial", tarefa: 1, ligada: true },
    ]);
  });
  it("não exclui o que está em tarefa nem o que o CRM sugere", () => {
    expect(motivoParaNaoExcluir(id("9"), cadencias, nome)).toMatch(/1ª tarefa de “aguardando_documentacao”/);
    expect(motivoParaNaoExcluir(id("14"), cadencias, nome)).toMatch(/desative/);
    expect(motivoParaNaoExcluir(id("22"), cadencias, nome)).toBeNull();
    expect(motivoParaNaoExcluir("00000000-0000-0000-0000-000000000000", cadencias, nome)).toBeNull();
  });
  it("toda mensagem que a regra devolve está protegida", () => {
    for (const status of ["novo", "conversa_inicial", "aguardando_cadastro", "em_negociacao", "reuniao_agendada"])
      for (const produto of ["CGI", "CONDOMINIO"])
        for (const consultorFalou of [true, false])
          for (const conversouComHeloisa of [true, false])
            for (const faltouReuniao of [true, false])
              for (const reuniaoFutura of [null, { hoje: true }, { hoje: false }])
                for (const diasSemContato of [1, 6, 40])
                  for (const t of [null, tarefa("mensagem", null)]) {
                    const s = sugerida({
                      status, produto, consultorFalou, conversouComHeloisa, faltouReuniao,
                      reuniaoFutura, diasSemContato, contatoNaEtapa: false, tarefa: t,
                    });
                    if (s) expect(ehSugeridaPeloCrm(s)).toBe(true);
                  }
  });
});
