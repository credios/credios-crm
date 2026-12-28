// Uma pessoa conversando com a Heloísa, contra o núcleo de verdade e sem banco.
// A IA é simulada: cada fala traz a leitura que ela faria.

import { expect } from "vitest";

import { PRAZOS_CONDOMINIO } from "@/lib/condominio/simulacao";
import type { DadosCadastro } from "@/lib/validators/cadastro-parceiro";
import type { ResultadoCadastro } from "@/lib/parceiros/cadastro";
import { decidirEntrada, EQUIPE_ASSUMIU } from "@/lib/whatsapp/parceiros/entrada";
import { normalizarLeitura } from "@/lib/whatsapp/parceiros/leitura";
import { decidirLembrete } from "@/lib/whatsapp/parceiros/lembretes";
import { conduzirTurno } from "@/lib/whatsapp/parceiros/nucleo";
import type { AvisoEquipe, DepsTurno, EstadoConversa, MensagemRecebida, SituacaoParceiro } from "@/lib/whatsapp/parceiros/tipos";

import { violacoes } from "./heloisa-parceiros-conferencia";

export const PORTAL = "https://parceiros.credios.com.br/portal-parceiro";
export const CONTATO = {
  nome: "Gabriel Meirelles",
  cargo: "Responsável pelo relacionamento com parceiros",
  email: "contato@exemplo.com.br",
  whatsapp: "+5547900000000",
  foto: null,
};
export const HORA = 60 * 60 * 1000;

type Fala = { texto?: string; anexo?: MensagemRecebida["anexo"] };
type LeituraCrua = Record<string, unknown>;

/** Uma pessoa conversando: guarda o estado e o que foi dito, como o serviço faz. */
export class Mundo {
  conversa: EstadoConversa | null = null;
  agora = new Date("2027-01-12T13:00:00Z");
  leadAtivo: { criadoEm: Date } | null = null;
  cadastro: SituacaoParceiro | null = null;
  bloqueado = false;
  bloqueioGrava = true;
  cadastrados: DadosCadastro[] = [];
  resultado: ResultadoCadastro | { tipo: "limite" } = { tipo: "criado", parceiroId: "p1" };
  conclui = true;
  linkAte: Date | null = null;
  acessos = 0;
  acessoFalha = false;
  /** O que ficou na conversa de parceiros e o que foi devolvido ao atendimento de cliente. */
  recebidas: { em: string; texto: string }[] = [];
  paraCliente: string[] = [];
  avisos: AvisoEquipe[] = [];
  chamadasIa = 0;
  falhas: string[] = [];
  linhas: string[] = [];
  enviadas: string[] = [];

  constructor(readonly telefone = "5547999990000") {}

  passar(horas: number, rotulo: string) {
    this.agora = new Date(this.agora.getTime() + horas * HORA);
    this.linhas.push(`_${rotulo}_`);
  }

  /** Mensagens seguidas, respondidas de uma vez. Devolve o que a Heloísa mandou. */
  async diz(falas: string | Fala[], ia?: LeituraCrua | Error): Promise<string[]> {
    const lista: Fala[] = typeof falas === "string" ? [{ texto: falas }] : falas;
    const lote: MensagemRecebida[] = [];
    let entrou = "nao_e_parceiro";
    for (const f of lista) {
      this.agora = new Date(this.agora.getTime() + 60_000);
      this.linhas.push(`**Pessoa**${citar(f.anexo ? `(${f.anexo})${f.texto ? ` ${f.texto}` : ""}` : f.texto!)}`);
      entrou = this.entrar(f.texto ?? "", f.anexo === "arquivo");
      if (entrou === "responder") {
        lote.push({ id: `m${lote.length}`, em: this.agora.toISOString(), texto: f.texto ?? "", anexo: f.anexo ?? null });
      }
    }
    if (lote.length === 0) {
      if (entrou === "avisar") this.linhas.push("_Sem resposta automática. A equipe é avisada de que a pessoa voltou a escrever._");
      else this.linhas.push(entrou === "guardar" ? "_A mensagem fica guardada, sem resposta automática._" : "_Segue no atendimento de cliente._");
      return [];
    }
    return this.conduz(lote, ia);
  }

  /** Uma mensagem que já estava na fila. */
  responde = (texto: string, ia?: LeituraCrua | Error) =>
    this.conduz([{ id: "m", em: this.agora.toISOString(), texto, anexo: null }], ia);

  private async conduz(lote: MensagemRecebida[], ia?: LeituraCrua | Error): Promise<string[]> {
    const deps: DepsTurno = {
      agora: () => this.agora,
      interpretar: async () => {
        this.chamadasIa++;
        if (!ia || ia instanceof Error) throw ia ?? new Error("IA chamada sem necessidade");
        return normalizarLeitura(JSON.stringify(ia));
      },
      prazosCondominio: async () => PRAZOS_CONDOMINIO,
      cadastrar: async (d) => {
        this.cadastrados.push(d);
        return this.resultado;
      },
      concluir: async () => (this.conclui ? { ok: true } : { ok: false, erro: "x" }),
      criarLink: async () => {
        this.linkAte = new Date(this.agora.getTime() + 7 * 24 * HORA);
        return `${PORTAL}/cadastro/codigo-do-link`;
      },
      reenviarAcesso: async () => {
        if (this.acessoFalha) return { ok: false };
        this.acessos++;
        return { ok: true, via: this.cadastro?.temSenha ? "senha" : "convite" };
      },
      registrarFalha: (onde) => void this.falhas.push(onde),
      situacaoParceiro: async () => this.cadastro,
      contato: async () => CONTATO,
      urlPortal: (c = "") => `${PORTAL}${c}`,
      bloquear: async () => {
        this.bloqueado = this.bloqueioGrava;
        return this.bloqueioGrava;
      },
      ligarParceiro: async (_, id) => {
        this.cadastro = {
          id,
          candidato: false,
          bloqueio: null,
          temSenha: false,
          contratoAssinado: false,
          percentualProprio: false,
          emailMascarado: "ma***@exemplo.com.br",
          fone: this.conversa!.fone,
        };
      },
      passarParaCliente: async (_, desde) => {
        if (this.leadAtivo) this.paraCliente.push(...this.recebidas.filter((m) => m.em >= desde).map((m) => m.texto));
        return !!this.leadAtivo;
      },
    };
    const antes = this.conversa!;
    const t = await conduzirTurno(antes, lote, [], deps);
    this.conversa = {
      ...t.estado,
      ...(antes.etapa === t.estado.etapa ? {} : { lembretes: 0, ultimoLembreteEm: null }),
      ...(t.mensagens.length ? { ultimaEnviadaEm: this.agora } : {}),
      linkExpiraEm: this.linkAte,
    };
    for (const m of t.mensagens) this.manda(m);
    if (t.mensagens.length === 0) this.linhas.push("_Sem resposta._");
    t.avisos.forEach((a) => this.avisar(a));
    return t.mensagens;
  }

  avisar(a: AvisoEquipe) {
    this.avisos.push(a);
    this.linhas.push(`_A equipe é avisada${a.semEmail ? " pelo próprio cadastro" : ""}: ${a.motivo}._`);
  }

  manda(m: string) {
    this.enviadas.push(m);
    this.linhas.push(`**Heloísa**${citar(m)}`);
  }

  entrar(texto: string, temArquivo: boolean): string {
    const c = this.conversa;
    const datas = c ? [c.ultimaRecebidaEm, c.ultimaEnviadaEm].flatMap((d) => (d ? [d.getTime()] : [])) : [];
    const d = decidirEntrada({
      texto,
      temArquivo,
      conversa: c && { ...c, ultimaAtividadeEm: datas.length ? new Date(Math.max(...datas)) : null },
      leadAtivo: this.leadAtivo,
      temCadastro: !!this.cadastro,
      bloqueado: this.bloqueado,
      agora: this.agora,
    });
    if (d.tipo === "nao_e_parceiro") {
      if (d.escolheuCredito) {
        Object.assign(c!, { situacao: "concluida", controle: { ...c!.controle, assunto: "credito" } });
        const antes = this.recebidas.filter((m) => m.em >= c!.controle.perguntaDe!).map((m) => m.texto);
        if (this.leadAtivo) this.paraCliente.push(...antes);
        this.linhas.push("_As mensagens que esperavam a pergunta vão junto para o atendimento de cliente._");
        if (d.tambemParceria) this.avisar({ tipo: "cliente", motivo: "Também quer ser parceiro", trecho: texto });
      }
      return d.tipo;
    }
    this.recebidas.push({ em: this.agora.toISOString(), texto });
    const base: EstadoConversa = c ?? {
      id: "c1",
      fone: "4799990000",
      telefone: this.telefone,
      parceiroId: this.cadastro?.id ?? null,
      etapa: "apresentacao",
      situacao: "ativa",
      dados: {},
      controle: {},
      humanoDesde: null,
      humanoMotivo: null,
      falhas: 0,
      lembretes: 0,
      ultimoLembreteEm: null,
      ultimaRecebidaEm: null,
      ultimaEnviadaEm: null,
      linkExpiraEm: null,
    };
    const r = d.tipo === "responder" ? d : ({} as Partial<Extract<typeof d, { tipo: "responder" }>>);
    this.conversa = {
      ...base,
      ultimaRecebidaEm: this.agora,
      lembretes: 0,
      ultimoLembreteEm: null,
      ...(r.etapa ? { etapa: r.etapa } : {}),
      ...(r.reabrir ? { situacao: "ativa" as const, humanoDesde: null, humanoMotivo: null, falhas: 0 } : {}),
      controle: {
        ...base.controle,
        ...(r.escolheuParceria ? { assunto: "parceiro" as const } : {}),
        ...(r.etapa === "identificacao" ? { assunto: null, perguntouAssunto: false, semPedido: !this.leadAtivo } : {}),
        ...(r.desbloquear ? { parouAqui: false, pausou: true } : {}),
      },
    };
    if (r.desbloquear) this.bloqueado = false;
    return d.tipo === "guardar" && d.avisarVolta ? "avisar" : d.tipo;
  }

  equipeAssume(texto: string) {
    this.linhas.push(`**Equipe**${citar(texto)}`);
    Object.assign(this.conversa!, { situacao: "humano", humanoDesde: this.agora, humanoMotivo: EQUIPE_ASSUMIU, ultimaEnviadaEm: this.agora });
  }

  lembrete(): string | null {
    const l = decidirLembrete({
      conversa: this.conversa!,
      parceiro: this.cadastro,
      agora: this.agora,
      aprovado: () => false,
      urls: { portal: PORTAL, contrato: `${PORTAL}/contrato` },
    });
    if (l?.via === "texto") {
      this.conversa!.lembretes++;
      this.manda(l.texto);
      return l.texto;
    }
    return null;
  }
}

const citar = (t: string) => `\n${t.split("\n").map((l) => (l ? `> ${l}  ` : ">")).join("\n")}`;

export const CPF = "529.982.247-25";
export const CNPJ = "11.222.333/0001-81";
export const EMAIL = "marina@exemplo.com.br";

/** Tudo que a Heloísa disse, conferido de uma vez. */
export function confereTextos(m: Mundo) {
  for (const texto of m.enviadas) {
    // O resumo repete o que a pessoa digitou: não é texto da Heloísa.
    const proprio = texto.includes("Ficou assim:") ? texto.replace(/Ficou assim:[\s\S]*?(?=Ao responder sim)/, "") : texto;
    expect(violacoes(proprio), texto).toEqual([]);
    expect((texto.match(/\?/g) ?? []).length, `mais de uma pergunta: ${texto}`).toBeLessThanOrEqual(1);
  }
}
