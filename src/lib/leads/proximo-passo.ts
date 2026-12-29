// "Próximo passo" da ficha do lead (plano de design, 2.4.1): o que fazer agora,
// numa linha. É a lógica dos baldes da Minha mesa (`lib/minha-mesa/queries.ts`)
// aplicada a UM lead. Puro (sem banco, sem relógio): quem chama entrega o estado
// já carregado e o "agora". Testado em tests/proximo-passo.test.ts.
//
// Ordem de prioridade (a primeira que valer ganha):
//   0. cliente esperando o contato combinado (vale até para lead encerrado que
//      voltou a escrever)
//   1. reunião sem registro
//   2. novo sem contato do consultor (prazo de 30 min; no Perfil A, 15 min do aviso)
//      — ou, sem dono, "Sem dono"
//   2b. o cliente escreveu por último e ninguém respondeu
//   3. passo da cadência vencido ou de hoje
//   4. documentos novos no portal
//   5. reunião marcada (futura)
//   5b. análise ou negociação sem notícia há 5 dias ("Dar notícia")
//   6. encerrado (motivo, quem, quando) — avaliado ANTES dos demais: lead
//      encerrado nunca cobra desfecho, cadência nem documentos
//   7. a Heloísa conduz e o usuário é o dono: o bloco só diz isso e oferece
//      "Assumi o atendimento" (decisão 22: a ação existe para todo lead CGI que
//      ela atende, mesmo sem nenhum passo pendente)
//   8. nada pendente → `null` (o bloco não aparece)

import { ehPerfilA } from "@/lib/leads/perfil";
import { primeiroContatoEnvelheceu } from "@/lib/minha-mesa/grupos";
import type { NivelPendencia } from "@/lib/reunioes/desfecho";
import { tituloPromessa } from "@/lib/promessas/hora";
import { rotuloMotivo } from "@/lib/promessas/regras";

export type PerfilUsuarioPasso = "admin" | "gerente" | "consultor" | "marketing";

/** Ação que a tela sabe executar. O texto do botão vem junto. */
export type AcaoPassoId =
  | "registrar_reuniao"
  | "whatsapp_registrar"
  | "whatsapp_sem_mensagem"
  | "ligacao_atendeu"
  | "ligacao_nao_atendeu"
  | "decisao_manter"
  | "decisao_encerrar"
  | "ja_falei"
  | "ja_respondi"
  | "encerrar_despedida"
  | "nao_vamos_seguir"
  | "ver_documentos"
  | "revisei"
  | "entrar_meet"
  | "reuniao_aconteceu"
  | "mudar_horario"
  | "reabrir"
  | "atribuir"
  | "assumir"
  | "simulacao_fundo"
  | "adiar"
  | "pular"
  | "ver_mensagem";

export type AcaoPasso = { id: AcaoPassoId; rotulo: string };

export type TomPasso = "acao" | "atraso" | "info";

export type TipoPasso =
  | "promessa"
  | "reuniao_sem_desfecho"
  | "primeiro_contato"
  | "sem_dono"
  | "respondeu"
  | "dar_noticia"
  | "cadencia"
  | "documentos_novos"
  | "reuniao_futura"
  | "atendimento_heloisa"
  | "encerrado";

export type PassoCadenciaTipo = "mensagem" | "ligacao" | "decisao";

export type ProximoPasso = {
  tipo: TipoPasso;
  tom: TomPasso;
  titulo: string;
  /** "vence em 12 min", "3 dias de atraso", "hoje". */
  prazo: string | null;
  /** Segunda linha: o que o cliente quer (promessa de contato). */
  detalhe?: string | null;
  /** Quem atende; `aba` leva à aba Conversa quando é a Heloísa. */
  quemAtende: { texto: string; aba: "conversa" | null } | null;
  /** Um só: o botão azul cheio da tela. */
  acaoPrincipal: AcaoPasso | null;
  /** Botões contornados: o primeiro ao lado do principal, os demais no menu (na decisão e na reunião marcada, todos à vista). */
  secundarias: AcaoPasso[];
  /** O resto, no menu "⋯" (adiar, pular, abrir sem a mensagem, ver a mensagem). */
  menu: AcaoPasso[];
  /** Passo da cadência por trás do título (a tela usa para a mensagem e o telefone). */
  cadencia: { tipo: PassoCadenciaTipo; passo: number; total: number; temMensagem: boolean } | null;
};

export type EntradaProximoPasso = {
  agora: Date;
  /** Fim do dia de hoje em Brasília: o passo da cadência "de hoje" vence até aqui. */
  fimDoDia: Date;
  usuario: {
    perfil: PerfilUsuarioPasso;
    /** Dono do lead (ou lead sem dono que o usuário pode conduzir): vê as ações. */
    ehDono: boolean;
    podeEditar: boolean;
    podeAtribuir: boolean;
    ehAdmin: boolean;
  };
  lead: {
    status: string;
    statusRotulo: string;
    encerrado: boolean;
    fechado: boolean;
    /** `PerfilLead` (src/lib/leads/perfil.ts) ou null. */
    perfil: string | null;
    produto: string;
    temDono: boolean;
    consultorNome: string | null;
    atribuidoEm: Date | null;
    /** O lead tem o telefone que a ação de WhatsApp precisa. */
    temWhatsapp: boolean;
  };
  /** A Heloísa conduz a conversa (só CGI). */
  heloisa: { conduzindo: boolean; mensagens: number };
  /** Regra em `lib/leads/contato-consultor.ts` (ter dono não conta). */
  consultorFezContato: boolean;
  /** Já conversou com a Heloísa e ninguém falou com ele: há mensagem pronta que retoma. */
  retomaConversa?: boolean;
  /** Úteis e corridos desde o início do prazo do primeiro contato (`sqlPrazoDesde`). */
  minutosUteisDoPrazo: number | null;
  minutosDoPrazo: number | null;
  /** `nivel` null: reunião antiga, sem prazo de registro. */
  reuniaoSemDesfecho: { quando: string; emAndamento: boolean; nivel: NivelPendencia | null } | null;
  reuniaoFutura: { quando: string; temLink: boolean } | null;
  cadencia: {
    passo: number;
    total: number;
    titulo: string;
    tipo: PassoCadenciaTipo;
    venceEm: Date;
    /** Ligação com mensagem de apoio ("não atendeu" já manda) ou decisão com despedida. */
    temMensagem: boolean;
  } | null;
  documentosNovos: number;
  /** Primeira mensagem do cliente ainda sem resposta. */
  esperandoDesde?: Date | null;
  /** Dias sem contato, só em análise e negociação e já passado o prazo de notícia. */
  diasSemNoticia?: number | null;
  /** Contato com hora combinada com o cliente, ainda em aberto. */
  promessa?: {
    para: Date;
    pedida: boolean;
    dita: boolean;
    motivo: string;
    assunto: string | null;
  } | null;
  encerramento: { motivo: string | null; por: string | null; quando: string | null } | null;
};

const SLA_PADRAO_MIN = 30;
const SLA_PERFIL_A_MIN = 15;
const DIA_MS = 86_400_000;

/** Etapas em que a simulação do fundo ainda ajuda o condomínio (até a reunião). */
const ETAPAS_INICIAIS = new Set([
  "novo",
  "aguardando_resposta",
  "conversa_inicial",
  "reuniao_agendada",
]);

/** O que dá para fazer com uma reunião marcada, em qualquer passo do lead. */
export const ACOES_REUNIAO_MARCADA: AcaoPasso[] = [
  { id: "reuniao_aconteceu", rotulo: "Já aconteceu" },
  { id: "mudar_horario", rotulo: "Mudar horário" },
];

export function formatarDuracaoCurta(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return h === 1 ? "1 hora" : `${h} horas`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 dia" : `${d} dias`;
}

function plural(n: number, um: string, varios: string): string {
  return n === 1 ? um : varios;
}

function quemAtende(e: EntradaProximoPasso): ProximoPasso["quemAtende"] {
  if (e.heloisa.conduzindo) {
    const n = e.heloisa.mensagens;
    return {
      texto:
        n > 0
          ? `Heloísa conduzindo · ${n} ${plural(n, "mensagem", "mensagens")}`
          : "Heloísa conduzindo",
      aba: "conversa",
    };
  }
  if (e.lead.temDono && e.lead.consultorNome) {
    const desde = e.lead.atribuidoEm ? ` desde ${formatarDiaMes(e.lead.atribuidoEm)}` : "";
    return { texto: `Com ${e.lead.consultorNome}${desde}`, aba: null };
  }
  if (!e.lead.temDono) return { texto: "Sem dono", aba: null };
  return null;
}

/** "03/12" em Brasília. */
export function formatarDiaMes(d: Date): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  }).format(d);
  return partes;
}

function acaoAssumir(e: EntradaProximoPasso): AcaoPasso[] {
  return e.heloisa.conduzindo && e.usuario.podeEditar
    ? [{ id: "assumir", rotulo: "Assumi o atendimento" }]
    : [];
}

function acaoSimulacao(e: EntradaProximoPasso): AcaoPasso[] {
  return e.lead.produto === "CONDOMINIO" && ETAPAS_INICIAIS.has(e.lead.status)
    ? [{ id: "simulacao_fundo", rotulo: "Simulação do fundo" }]
    : [];
}

/** Sem ação para quem não é o dono: o bloco só informa. */
function semAcao(p: ProximoPasso, e: EntradaProximoPasso): ProximoPasso {
  if (e.usuario.ehDono) return p;
  return { ...p, tom: "info", acaoPrincipal: null, secundarias: [], menu: [] };
}

export function calcularProximoPasso(e: EntradaProximoPasso): ProximoPasso | null {
  // Marketing não vê o bloco (CLAUDE.md §5: telas operacionais fechadas).
  if (e.usuario.perfil === "marketing") return null;

  const atendimento = quemAtende(e);
  const { lead } = e;

  // 0. Cliente esperando: a Credios deu uma hora (ou ele voltou a escrever).
  if (e.promessa) {
    const { titulo, vencida } = tituloPromessa(e.promessa, e.agora);
    return semAcao(
      {
        tipo: "promessa",
        tom: vencida ? "atraso" : "acao",
        titulo,
        prazo: null,
        detalhe: [rotuloMotivo(e.promessa.motivo), e.promessa.assunto].filter(Boolean).join(" · "),
        quemAtende: atendimento,
        acaoPrincipal: !lead.temWhatsapp
          ? null
          : e.retomaConversa
            ? { id: "whatsapp_registrar", rotulo: "Abrir WhatsApp com a mensagem" }
            : { id: "whatsapp_sem_mensagem", rotulo: "Falar no WhatsApp" },
        secundarias: [{ id: "ja_falei", rotulo: "Já falei" }],
        menu: [
          ...(lead.temWhatsapp && e.retomaConversa
            ? ([
                { id: "whatsapp_sem_mensagem", rotulo: "Abrir sem a mensagem" },
                { id: "ver_mensagem", rotulo: "Ver e ajustar a mensagem" },
              ] as AcaoPasso[])
            : []),
          { id: "ligacao_nao_atendeu", rotulo: "Liguei e não atendeu" },
          ...(lead.encerrado ? [] : ([{ id: "nao_vamos_seguir", rotulo: "Não vamos seguir" }] as AcaoPasso[])),
        ],
        cadencia: null,
      },
      e,
    );
  }

  // 6. Encerrado: nada a fazer além de reabrir. Vem antes dos demais para um
  // lead encerrado nunca cobrar passo de cadência nem desfecho velho.
  if (lead.encerrado) {
    const motivo = e.encerramento?.motivo?.trim();
    const quem = e.encerramento?.por?.trim();
    const quando = e.encerramento?.quando?.trim();
    const quemQuando = [quem ? `por ${quem}` : null, quando].filter(Boolean).join(" · ");
    // Fechado só o admin reabre; os demais encerrados, quem pode editar.
    const podeReabrir = lead.fechado ? e.usuario.ehAdmin : e.usuario.podeEditar;
    return {
      tipo: "encerrado",
      tom: "info",
      titulo: motivo ? `${lead.statusRotulo} · ${motivo}` : lead.statusRotulo,
      prazo: quemQuando || null,
      quemAtende: null,
      acaoPrincipal: null,
      secundarias: podeReabrir ? [{ id: "reabrir", rotulo: "Reabrir" }] : [],
      menu: [],
      cadencia: null,
    };
  }

  // 1. Reunião sem registro (dá para registrar desde o começo dela).
  if (e.reuniaoSemDesfecho) {
    const { quando, emAndamento, nivel } = e.reuniaoSemDesfecho;
    return semAcao(
      {
        tipo: "reuniao_sem_desfecho",
        tom: !emAndamento && (nivel === "urgente" || nivel === "travado") ? "atraso" : "acao",
        titulo: emAndamento ? `Reunião de ${quando} em andamento` : `Como foi a reunião de ${quando}?`,
        prazo: null,
        detalhe:
          emAndamento || !nivel
            ? null
            : "Conte em poucas frases, ou dite. Este cliente fica parado até o registro.",
        quemAtende: atendimento,
        acaoPrincipal: { id: "registrar_reuniao", rotulo: "Registrar a reunião" },
        secundarias: emAndamento ? [{ id: "entrar_meet", rotulo: "Entrar na reunião" }] : [],
        menu: emAndamento ? [{ id: "mudar_horario", rotulo: "Mudar horário" }] : [],
        cadencia: null,
      },
      e,
    );
  }

  // 2. Novo sem contato do consultor. Depois que o prazo envelhece, quem
  // escreveu cai no 2b, como na Minha mesa.
  const respondeuTarde =
    !!e.esperandoDesde &&
    !!lead.atribuidoEm &&
    primeiroContatoEnvelheceu(lead.atribuidoEm, e.agora);
  if (lead.status === "novo" && !e.consultorFezContato && !(lead.temDono && respondeuTarde)) {
    if (!lead.temDono) {
      return {
        tipo: "sem_dono",
        tom: "info",
        titulo: "Sem dono",
        prazo: null,
        quemAtende: atendimento,
        acaoPrincipal: null,
        secundarias: e.usuario.podeAtribuir ? [{ id: "atribuir", rotulo: "Atribuir consultor" }] : [],
        menu: [],
        cadencia: null,
      };
    }
    const slaMin = ehPerfilA(lead.perfil) ? SLA_PERFIL_A_MIN : SLA_PADRAO_MIN;
    const uteis = e.minutosUteisDoPrazo;
    let prazo: string | null = null;
    let tom: TomPasso = "acao";
    if (uteis != null) {
      const restante = slaMin - uteis;
      if (restante > 0) {
        prazo = `vence em ${restante} min`;
      } else {
        tom = "atraso";
        prazo = e.minutosDoPrazo != null
          ? `atrasado há ${formatarDuracaoCurta(e.minutosDoPrazo)}`
          : "atrasado";
      }
    }
    return semAcao(
      {
        tipo: "primeiro_contato",
        tom,
        titulo: "Primeiro contato",
        prazo,
        quemAtende: atendimento,
        acaoPrincipal: lead.temWhatsapp
          ? { id: "whatsapp_registrar", rotulo: "Abrir WhatsApp e registrar contato" }
          : null,
        secundarias: [...acaoAssumir(e), ...acaoSimulacao(e)].slice(0, 2),
        menu: [
          ...(lead.temWhatsapp
            ? ([{ id: "whatsapp_sem_mensagem", rotulo: "Abrir sem a mensagem" }] as AcaoPasso[])
            : []),
          { id: "ver_mensagem", rotulo: "Ver e ajustar a mensagem" },
        ],
        cadencia: null,
      },
      e,
    );
  }

  // 2b. O cliente escreveu e ninguém respondeu.
  if (e.esperandoDesde) {
    const min = (e.agora.getTime() - e.esperandoDesde.getTime()) / 60_000;
    return semAcao(
      {
        tipo: "respondeu",
        tom: min >= 24 * 60 ? "atraso" : "acao",
        titulo: `O cliente respondeu há ${formatarDuracaoCurta(Math.max(1, min))}`,
        prazo: null,
        quemAtende: atendimento,
        acaoPrincipal: lead.temWhatsapp
          ? { id: "whatsapp_sem_mensagem", rotulo: "Responder no WhatsApp" }
          : null,
        secundarias: [{ id: "ja_respondi", rotulo: "Já respondi" }],
        menu: [],
        cadencia: null,
      },
      e,
    );
  }

  // 3. Passo da cadência vencido ou de hoje.
  const cad = e.cadencia;
  if (cad && cad.venceEm.getTime() <= e.fimDoDia.getTime()) {
    const atrasoDias = Math.max(0, Math.floor((e.agora.getTime() - cad.venceEm.getTime()) / DIA_MS));
    const ordinal = `Passo ${cad.passo + 1} de ${cad.total}`;
    const prazo = atrasoDias > 0 ? `${atrasoDias} ${plural(atrasoDias, "dia", "dias")} de atraso` : "hoje";
    const tom: TomPasso = atrasoDias > 0 ? "atraso" : "acao";
    const base = { tipo: "cadencia" as const, tom, prazo, quemAtende: atendimento };
    const menu: AcaoPasso[] = [
      { id: "adiar", rotulo: "Adiar…" },
      { id: "pular", rotulo: "Pular" },
    ];

    if (cad.tipo === "mensagem") {
      return semAcao(
        {
          ...base,
          titulo: `${ordinal} · ${cad.titulo}`,
          acaoPrincipal: lead.temWhatsapp
            ? { id: "whatsapp_registrar", rotulo: "Abrir WhatsApp e registrar contato" }
            : null,
          secundarias: [...acaoAssumir(e), ...acaoSimulacao(e)].slice(0, 2),
          menu: [
            ...menu,
            ...(lead.temWhatsapp
              ? ([{ id: "whatsapp_sem_mensagem", rotulo: "Abrir sem a mensagem" }] as AcaoPasso[])
              : []),
            { id: "ver_mensagem", rotulo: "Ver e ajustar a mensagem" },
          ],
          cadencia: { tipo: "mensagem", passo: cad.passo, total: cad.total, temMensagem: true },
        },
        e,
      );
    }
    if (cad.tipo === "ligacao") {
      return semAcao(
        {
          ...base,
          titulo: `${ordinal} · ligação`,
          acaoPrincipal: { id: "ligacao_atendeu", rotulo: "Liguei — atendeu" },
          secundarias: ([
            {
              id: "ligacao_nao_atendeu",
              rotulo: cad.temMensagem ? "Não atendeu — mandar mensagem" : "Não atendeu",
            },
            ...acaoAssumir(e),
            ...acaoSimulacao(e),
          ] as AcaoPasso[]).slice(0, 2),
          menu,
          cadencia: { tipo: "ligacao", passo: cad.passo, total: cad.total, temMensagem: cad.temMensagem },
        },
        e,
      );
    }
    // Fim de cadência: decidir. Nenhum botão azul: as duas saídas têm o mesmo peso.
    return semAcao(
      {
        ...base,
        titulo: `${ordinal} · decidir`,
        acaoPrincipal: null,
        secundarias: [
          { id: "decisao_manter", rotulo: "Manter +7 dias" },
          { id: "decisao_encerrar", rotulo: "Encerrar — sem resposta" },
        ],
        menu: [
          { id: "adiar", rotulo: "Adiar…" },
          ...(cad.temMensagem && lead.temWhatsapp
            ? ([
                { id: "encerrar_despedida", rotulo: "Encerrar e se despedir" },
                { id: "ver_mensagem", rotulo: "Ver a despedida" },
              ] as AcaoPasso[])
            : []),
        ],
        cadencia: { tipo: "decisao", passo: cad.passo, total: cad.total, temMensagem: cad.temMensagem },
      },
      e,
    );
  }

  // 4. Documentos novos no portal.
  if (e.documentosNovos > 0) {
    const n = e.documentosNovos;
    return semAcao(
      {
        tipo: "documentos_novos",
        tom: "acao",
        titulo: `${n} ${plural(n, "documento novo", "documentos novos")}`,
        prazo: null,
        quemAtende: atendimento,
        acaoPrincipal: { id: "ver_documentos", rotulo: "Ver documentos" },
        secundarias: [{ id: "revisei", rotulo: "Revisei — dei retorno" }],
        menu: [],
        cadencia: null,
      },
      e,
    );
  }

  // 5. Reunião marcada. Ela pode ter acontecido antes da hora ou mudado de
  // horário na conversa com o cliente: as duas saídas ficam à vista, também
  // para a gestão (não é cobrança, é correção).
  if (e.reuniaoFutura) {
    const passo = semAcao(
      {
        tipo: "reuniao_futura",
        tom: "info",
        titulo: `Reunião ${e.reuniaoFutura.quando}`,
        prazo: null,
        quemAtende: atendimento,
        acaoPrincipal: e.reuniaoFutura.temLink ? { id: "entrar_meet", rotulo: "Entrar no Meet" } : null,
        secundarias: [],
        menu: [...acaoAssumir(e), ...acaoSimulacao(e)],
        cadencia: null,
      },
      e,
    );
    return e.usuario.podeEditar ? { ...passo, secundarias: ACOES_REUNIAO_MARCADA } : passo;
  }

  // 5b. Em análise ou negociação, quem deve notícia é a Credios.
  if (e.diasSemNoticia != null) {
    const n = e.diasSemNoticia;
    return semAcao(
      {
        tipo: "dar_noticia",
        tom: "acao",
        titulo: "Dar notícia",
        prazo: `sem contato há ${n} ${plural(n, "dia", "dias")}`,
        quemAtende: atendimento,
        acaoPrincipal: lead.temWhatsapp
          ? { id: "whatsapp_registrar", rotulo: "Abrir WhatsApp e registrar contato" }
          : null,
        secundarias: [{ id: "ja_respondi", rotulo: "Já falei com ele" }],
        menu: lead.temWhatsapp
          ? [
              { id: "whatsapp_sem_mensagem", rotulo: "Abrir sem a mensagem" },
              { id: "ver_mensagem", rotulo: "Ver e ajustar a mensagem" },
            ]
          : [],
        cadencia: null,
      },
      e,
    );
  }

  // 7. A Heloísa conduz: o dono pode assumir a qualquer momento.
  if (e.heloisa.conduzindo && e.usuario.ehDono && e.usuario.podeEditar) {
    return {
      tipo: "atendimento_heloisa",
      tom: "info",
      titulo: "Sem passo pendente",
      prazo: null,
      quemAtende: atendimento,
      acaoPrincipal: null,
      secundarias: acaoAssumir(e),
      menu: [],
      cadencia: null,
    };
  }

  // 8. Nada pendente: o bloco não aparece.
  return null;
}
