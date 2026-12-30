import type { leads } from "../../../db/schema";
import type { InferSelectModel } from "drizzle-orm";
import { gerarJson, type Mensagem } from "@/lib/ia/conversa";
import type { ClasseImovel, DividaLoteadora } from "@/lib/sdr/qualificacao";
import { DONO_CONJUGE } from "@/lib/documentos/lista";
import type { EnvioNaExplicacao } from "@/lib/piloto/mensagens";
import { prazoEmDatas } from "@/lib/whatsapp/base-credios";
import type { RespostaAoMinimo } from "@/lib/whatsapp/credito-minimo";
import { blocoAudio, type DecisaoAudio } from "@/lib/whatsapp/audios/regras";
import { aparar, prometeContato, quaseIgual } from "@/lib/whatsapp/guardas";
import { linkDuvidoso, tirarLinkDuvidoso } from "@/lib/whatsapp/links";
import { blocoMomento, CORRECAO_ACHOU_CARO, excessoNaResposta, soAchouCaro, type Momento } from "@/lib/whatsapp/momento";
import { PROMPT_HELOISA } from "@/lib/whatsapp/prompt-heloisa";

type Lead = InferSelectModel<typeof leads>;

// Modelo em src/lib/ia/modelos.ts, chamado por src/lib/ia/conversa.ts com esforço baixo: na maioria das mensagens
// ele quase não pensa; pensa quando precisa (datas, "hoje/amanhã", cliente
// confuso).

export const ESTADOS_CIVIS_INFORMADOS = ["solteiro", "casado", "uniao_estavel", "divorciado", "viuvo"] as const;
export type EstadoCivilInformado = (typeof ESTADOS_CIVIS_INFORMADOS)[number];

/** Como ele trabalha, com os nomes do cadastro (OCUPACOES): muda a lista de documentos. */
export const OCUPACOES_INFORMADAS = ["CLT", "Autônomo", "Empresário", "Servidor Público", "Aposentado"] as const;
export type OcupacaoInformada = (typeof OCUPACOES_INFORMADAS)[number];

/** De quem é o imóvel. Texto que o consultor lê na ficha. */
export const TITULARIDADES = ["no nome do cliente", "no nome de outra pessoa", "no nome de empresa"] as const;

export type Qualificacao = {
  objetivo?: string;
  titularidade?: string;
  tem_imovel_garantia?: "sim" | "nao" | "nao_sei";
  imovel_regularizado?: "sim" | "nao" | "nao_sei";
  pendencia_juridica?: string;
  pendencia_bloqueante?: "sim" | "nao" | "nao_sei";
  urgencia?: "ate_30_dias" | "1_3_meses" | "sem_pressa";
  classe_imovel?: ClasseImovel;
  /** Só lote/terreno: ainda deve à loteadora? */
  divida_loteadora?: DividaLoteadora;
  imovel_financiado?: "sim" | "nao" | "nao_sei";
  valor_credito_reais?: number;
  valor_imovel_reais?: number;
  saldo_devedor_reais?: number;
  avaliacao_simulacao?: "faz_sentido" | "quer_ajustar" | "nao_faz_sentido";
  comentario_simulacao?: string;
};

export const SINAIS = [
  "pediu_atendente",
  "consultor_ausente",
  "desistiu",
  "precisa_consultor",
] as const;
export type Sinal = (typeof SINAIS)[number];

export type HeloisaTurn = {
  resposta: string;
  /** Mensagem só de cortesia — não responder. */
  silenciar: boolean;
  qualificacao: Qualificacao;
  encerrar: boolean;
  /** ISO do horário que o cliente confirmou (agendamento ou remarcação). */
  agendar?: { inicio: string } | null;
  /** Cliente quer CANCELAR/desmarcar a reunião (fase de remarcação). */
  cancelar?: boolean;
  sinais: Sinal[];
  notaConsultor: string;
  anexarLinkReuniao: boolean;
  valoresConfirmados: boolean;
  /** Falou em menos que o mínimo: o que respondeu ao ouvir isso. */
  respostaAoMinimo: RespostaAoMinimo | null;
  /** Mandar o link dos documentos (padrão) ou a lista por aqui (se ele pediu). */
  pedirDocumentos: "link" | "whatsapp" | null;
  ofereceuDocumentos: boolean;
  /** Quando o cliente quer que falem com ele: "AAAA-MM-DDTHH:MM" ou "". */
  horarioContato: string;
  naoDeclaraIr: "titular" | "conjuge" | null;
  /** Contato do cônjuge que ele escreveu nesta troca, como a IA leu ("" = nada). */
  contatoConjuge: { telefone: string; email: string };
  /** Estado civil que o cliente disse nesta troca. */
  estadoCivilInformado: EstadoCivilInformado | null;
  ocupacaoInformada: OcupacaoInformada | null;
  /** Quer o áudio "como a Credios funciona" depois da resposta. Só no atendimento por IA. */
  audio: boolean;
};

export type SlotContexto = { inicioISO: string; label: string };

export type { Mensagem };

// ── Schema da resposta (saída estruturada: o JSON vem sempre válido) ─────────

const nulo = (s: Record<string, unknown>) => ({ anyOf: [s, { type: "null" }] });
const SIM_NAO = { type: "string", enum: ["sim", "nao", "nao_sei"] };

export const RESPOSTA_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "resposta",
    "silenciar",
    "qualificacao",
    "encerrar",
    "agendar",
    "cancelar",
    "sinais",
    "nota_consultor",
    "anexar_link_reuniao",
    "valores_confirmados",
    "minimo_credito",
    "pedir_documentos",
    "ofereceu_documentos",
    "horario_contato",
    "nao_declara_ir",
    "conjuge_telefone",
    "conjuge_email",
    "estado_civil_informado",
    "ocupacao_informada",
    "audio",
  ],
  properties: {
    resposta: { type: "string" },
    silenciar: { type: "boolean" },
    qualificacao: {
      type: "object",
      additionalProperties: false,
      required: [
        "objetivo",
        "titularidade",
        "tem_imovel_garantia",
        "imovel_regularizado",
        "pendencia_juridica",
        "pendencia_bloqueante",
        "urgencia",
        "classe_imovel",
        "imovel_financiado",
        "valor_credito_reais",
        "valor_imovel_reais",
        "saldo_devedor_reais",
        "divida_loteadora",
        "avaliacao_simulacao",
        "comentario_simulacao",
      ],
      properties: {
        objetivo: nulo({ type: "string" }),
        titularidade: nulo({ type: "string", enum: [...TITULARIDADES, DONO_CONJUGE] }),
        tem_imovel_garantia: nulo(SIM_NAO),
        imovel_regularizado: nulo(SIM_NAO),
        pendencia_juridica: nulo({ type: "string" }),
        pendencia_bloqueante: nulo(SIM_NAO),
        urgencia: nulo({ type: "string", enum: ["ate_30_dias", "1_3_meses", "sem_pressa"] }),
        classe_imovel: nulo({
          type: "string",
          enum: [
            "residencial",
            "comercial",
            "terreno_em_condominio",
            "terreno_fora_condominio",
            "rural",
            "outro",
          ],
        }),
        imovel_financiado: nulo(SIM_NAO),
        valor_credito_reais: nulo({ type: "number" }),
        valor_imovel_reais: nulo({ type: "number" }),
        saldo_devedor_reais: nulo({ type: "number" }),
        // Sem null de propósito: enum/string simples não contam como união.
        divida_loteadora: { type: "string", enum: ["nao_informado", "sim", "nao", "nao_sei"] },
        avaliacao_simulacao: {
          type: "string",
          enum: ["nao_avaliou", "faz_sentido", "quer_ajustar", "nao_faz_sentido"],
        },
        comentario_simulacao: { type: "string" },
      },
    },
    encerrar: { type: "boolean" },
    agendar: nulo({
      type: "object",
      additionalProperties: false,
      required: ["inicio"],
      properties: { inicio: { type: "string" } },
    }),
    cancelar: { type: "boolean" },
    sinais: { type: "array", items: { type: "string", enum: [...SINAIS] } },
    nota_consultor: { type: "string" },
    anexar_link_reuniao: { type: "boolean" },
    valores_confirmados: { type: "boolean" },
    minimo_credito: { type: "string", enum: ["nao_se_aplica", "aceita", "recusa"] },
    pedir_documentos: { type: "string", enum: ["nao", "link", "whatsapp"] },
    ofereceu_documentos: { type: "boolean" },
    horario_contato: { type: "string" },
    nao_declara_ir: { type: "string", enum: ["nao_informado", "titular", "conjuge"] },
    conjuge_telefone: { type: "string" },
    conjuge_email: { type: "string" },
    estado_civil_informado: { type: "string", enum: ["nao_informado", ...ESTADOS_CIVIS_INFORMADOS] },
    ocupacao_informada: { type: "string", enum: ["nao_informado", ...OCUPACOES_INFORMADAS] },
    audio: { type: "boolean", description: "true só quando o contexto oferece o áudio e ele cabe agora." },
  },
} as const;

// ── Contexto dinâmico do lead ───────────────────────────────────────────────

export type FasePosQualificacao = {
  consultorNome: string | null;
  /** Reunião futura ou que acabou de acontecer (janela da conversa). */
  reuniao: { rotulo: string; agoraEhAHora: boolean } | null;
  statusLabel: string;
  /** O consultor já falou com o cliente (só enquanto HELOISA_CEDE_VEZ está desligada). */
  humanoAssumiu?: boolean;
};

export type OpcoesTurno = {
  slots?: SlotContexto[];
  remarcacao?: { reuniaoAtual: string };
  posQualificacao?: FasePosQualificacao;
  /** Taxa de partida, com o texto pronto ("a partir de 1,09% a.m. + IPCA"). */
  taxa?: string;
  /** O que a parcela da simulação já conta ("juros, IOF e a estimativa dos seguros obrigatórios"). */
  parcelaInclui?: string;
  /** Contato já combinado com o cliente ("Rodrigo fala com ele hoje até as 15h"). */
  contatoCombinado?: string | null;
  /** O que o motor ainda precisa saber (fase de qualificação). */
  faltando?: string[];
  /** Simulação indicativa em PDF: já foi, vai neste turno (se o cliente confirmar os valores) ou não vai. */
  /** `espera_lote`: sai depois de saber se o lote fica em condomínio e se está quitado. */
  simulacao?: "enviada" | "prevista" | "enviando_agora" | "nao_prevista" | "espera_lote";
  /** Falou neste valor (reais), já ouviu o mínimo e ainda não respondeu. */
  minimoEmAberto?: number | null;
  /** O que o cliente já disse da simulação (último registro). */
  avaliacaoSimulacao?: string | null;
  /** Reunião que o cliente já marcou no site (qualificação antes dela). */
  reuniaoMarcada?: { consultor: string | null; rotulo: string };
  /** Cônjuge/companheiro citado em documento, com cadastro sem união. */
  conjugeCitado?: string | null;
  /**
   * Está no atendimento por IA agora. O roteiro é o mesmo para todos: isto só
   * muda o caminho (documentos primeiro, sem oferta de reunião). Ver `blocoCaminho`.
   */
  piloto?: boolean;
  /** Os horários foram oferecidos "por vídeo ou telefone". */
  aceitaTelefone?: boolean;
  /** Parcelas, quitação, soma e IPCA já calculados. */
  parcelas?: string | null;
  /** As perguntas acabaram: escrever a passagem para os documentos. Só no piloto. */
  seguir?: { envio: EnvioNaExplicacao; jaRespondeu?: string };
  /** O que ele ainda não ouviu da Credios, em palavras. */
  porDizer?: string[];
  /** Em que pé está o atendimento, pelo CRM. Só depois da qualificação. */
  momento?: { qual: Momento; bancos: number };
  /** Quem da equipe confere o caso ("o Rodrigo"). */
  quemConfere?: string | null;
  /** O áudio "como a Credios funciona" cabe nesta resposta? Só no piloto. */
  audio?: DecisaoAudio;
  /** Documentação essencial deste cliente. */
  documentos?: {
    ofertada: boolean;
    /** O link já saiu? */
    linkEnviado?: boolean;
    recebidos: string[];
    faltando: string[];
    /** Telefone ou e-mail do cônjuge que falta, com o que dizer ao solicitar. */
    contatoFalta?: string | null;
    /** Arquivos que chegaram nesta mensagem, já lidos. */
    chegaramAgora: string[];
  };
};

function brl(centavos: number | null | undefined): string | null {
  if (centavos == null) return null;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    centavos / 100,
  );
}

/** Depois das perguntas. As regras estão no roteiro. */
function blocoDepoisDasPerguntas(p: FasePosQualificacao): string {
  const consultor = p.consultorNome ? p.consultorNome.split(/\s+/)[0] : null;
  return `

# As perguntas sobre o caso já terminaram
- Consultor responsável: ${consultor ?? "ainda não definido"}.
- Situação do caso: ${p.statusLabel}.
- Reunião: ${p.reuniao ? `${p.reuniao.rotulo} (horário de Brasília)${p.reuniao.agoraEhAHora ? ", e é agora (ou acabou de começar)" : ""}` : "nenhuma"}.${
    p.reuniao
      ? "\n- Pediu o link do vídeo: anexar_link_reuniao. Quer mudar a reunião: precisa_consultor."
      : ""
  }${
    p.humanoAssumiu ? "\n- O consultor já está atendendo este cliente. Seja breve e nunca contradiga o que ele combinou." : ""
  }
- Não pergunte de novo o que já se sabe do caso. Se ele contar que o lote ainda deve à loteadora, registre divida_loteadora = sim e marque precisa_consultor.`;
}

const COMO_SEGUIR: Record<EnvioNaExplicacao, string> = {
  comecar:
    "Agora são os documentos: com eles a solicitação vai às instituições e voltam propostas de verdade, no lugar da estimativa. Termine perguntando se pode mandar o link (ofereceu_documentos = true).",
  junto:
    "O link e a lista dos documentos vão logo abaixo da sua mensagem, postos pelo sistema: não fale de como mandar. Termine sem pergunta.",
  pedido: "Ele já tem o link e a lista. Conte o que acontece quando os documentos chegarem. Não cobre nem peça de novo.",
  andamento: "Ele já começou a mandar os documentos. Conte o que acontece quando chegar o que falta.",
  completo:
    "Os documentos já chegaram todos. Conte que o consultor confere e leva a solicitação às instituições, e que você avisa por aqui a cada passo. Termine sem pergunta.",
};

/** As perguntas acabaram: em vez de um texto pronto, ela mesma faz a passagem (29/12/2026). */
function blocoSeguir(s: NonNullable<OpcoesTurno["seguir"]>, comAudio: boolean): string {
  return `

# Agora
Não falta perguntar mais nada: a solicitação pode seguir. Escreva a mensagem que leva a conversa adiante, no mesmo tom, sem título, sem resumo e sem dizer que já tem as respostas.
- Comece pelo que ele acabou de dizer, se pede resposta.${s.jaRespondeu ? ` Você já tinha escrito isto, aproveite o que servir: "${s.jaRespondeu}"` : ""}
- ${COMO_SEGUIR[s.envio]}
${comAudio ? "- O áudio desta resposta conta como a Credios trabalha e o que acontece depois dos documentos: não escreva nada disso, e marque audio = true. Se ele estiver se despedindo, ocupado ou pedindo tempo, audio = false: não é hora.\n" : s.envio === "comecar" ? "- Se ele ainda não ouviu por que vale a pena fazer por aqui (lista abaixo), junte uma ou duas frases com o que mais pesa no caso dele. Não conte tudo.\n" : "- Ele já decidiu seguir: nada de contar vantagem da Credios. Não repita prazo, custo nem documento que já apareceu na conversa. Se não sobrou nada de novo para contar, uma ou duas frases bastam.\n"}- Se ele estiver se despedindo ou pedindo tempo, ou se pôs uma condição para continuar, respeite: responda isso e não peça nada.
- Só "resposta", "ofereceu_documentos" e "audio" valem agora.`;
}

function blocoPorDizer(porDizer: string[] = []): string {
  return `# O que ele ainda não ouviu sobre a Credios
${porDizer.length ? porDizer.map((x) => `- ${x}`).join("\n") : "- nada: já ouviu o essencial. Não repita."}`;
}

function blocoDocumentos(d: OpcoesTurno["documentos"]): string {
  if (!d) return "";
  const linhas = [
    `- Documentos para começar a análise: ${d.faltando.length === 0 ? "COMPLETOS" : `faltam ${d.faltando.join("; ")}`}${d.recebidos.length ? ` | já recebidos: ${d.recebidos.join("; ")}` : ""}`,
    ...(d.contatoFalta ? [`- ${d.contatoFalta}.`] : []),
    `- Já oferecemos o link dos documentos? ${d.ofertada ? "sim" : "ainda não"}${
      d.linkEnviado === undefined ? "" : d.linkEnviado ? " | já ENVIAMOS o link" : " | o link ainda NÃO foi enviado"
    }`,
  ];
  if (d.chegaramAgora.length) {
    linhas.push(
      `- Arquivos que chegaram NESTA mensagem (já organizados): ${d.chegaramAgora.join("; ")}. Agradeça em uma frase curta. Não liste o que falta a cada arquivo: só diga se ele perguntar, se faltar um único item ou se estiver tudo completo. Se algum ficou difícil de ler ou faltam páginas da matrícula, peça de novo com gentileza, uma vez. Não comente o conteúdo (ônus, dívidas, valores) nem a data da matrícula.`,
    );
  }
  return `\n${linhas.join("\n")}`;
}

function blocoExtras(o: OpcoesTurno): string {
  const linhas: string[] = [];
  if (o.reuniaoMarcada) {
    linhas.push(
      `- O cliente JÁ marcou pelo site uma reunião por vídeo${o.reuniaoMarcada.consultor ? ` com ${o.reuniaoMarcada.consultor.split(/\s+/)[0]}` : ""} em ${o.reuniaoMarcada.rotulo} (horário de Brasília). Ela já está na agenda — pode citá-la. Faça o roteiro normalmente, curto, pra o consultor chegar preparado. Não ofereça horários; na abertura, lembre a reunião em poucas palavras. Se ele pedir o link, marque anexar_link_reuniao. Se ele quiser mudar a reunião, marque precisa_consultor.`,
    );
  }
  if (o.minimoEmAberto) {
    linhas.push(
      `- Ele falou em ${brl(o.minimoEmAberto * 100)} de crédito e já ouviu que o mínimo é R$ 100 mil. Falta dizer se esse valor interessa. Responda ao que ele disser; se ele não tratou disso, volte a essa pergunta e deixe as outras para depois. Preencha minimo_credito quando ele responder.`,
    );
  }
  if (o.contatoCombinado) {
    linhas.push(
      `- Contato já combinado com o cliente: ${o.contatoCombinado}. Ele já sabe: só fale disso se ele perguntar, repetindo exatamente isso. Marque pediu_atendente só se ele quiser outro horário. O consultor lê esta conversa antes de falar com ele.`,
    );
  }
  if (o.conjugeCitado) {
    linhas.push(
      `- Um documento cita cônjuge/companheiro(a) (${o.conjugeCitado}) e o cadastro não indica casamento nem união estável. Pergunte com naturalidade se vivem em união estável (a pessoa pode precisar assinar e mandar documentos) e registre estado_civil_informado.`,
    );
  }
  return linhas.length ? `\n${linhas.join("\n")}` : "";
}

/** Escolheu o horário e perguntou outra coisa: a pergunta ficava sem resposta (simulações de 29/12/2026). */
const DUVIDA_COM_HORARIO =
  "- Se na mesma mensagem em que escolheu o horário ele perguntou ou contou outra coisa, responda isso na resposta: ela sai antes da confirmação do sistema. Se só escolheu o horário, deixe a resposta vazia.";

/** Contexto dinâmico do lead (vai depois do system prompt cacheável). */
export function buildLeadContext(lead: Lead, opts: OpcoesTurno = {}): string {
  const nome = lead.nome ? lead.nome.split(/\s+/)[0] : "(desconhecido)";
  const valor = brl(lead.valorCreditoCentavos) ?? "(não informado)";
  const imovel = brl(lead.valorImovelCentavos) ?? "(não informado)";
  const cidade = lead.cidade ?? "(não informada)";
  // Data de HOJE em Brasília — sem isso a IA não mapeia "hoje"/"amanhã" pras
  // datas absolutas dos horários (já confundiu "hoje" com a data 30/06 que ERA hoje).
  const hoje = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());
  const jaSabe: string[] = [];
  if (opts.simulacao === "enviada") jaSabe.push("valores da simulação");
  if (lead.qualifObjetivo) jaSabe.push(`objetivo: ${lead.qualifObjetivo}`);
  if (lead.qualifTitularidade) jaSabe.push(`titularidade: ${lead.qualifTitularidade}`);
  if (lead.qualifTemImovelGarantia)
    jaSabe.push(`tem imóvel p/ garantia: ${lead.qualifTemImovelGarantia}`);
  if (lead.qualifImovelRegularizado)
    jaSabe.push(`imóvel regularizado: ${lead.qualifImovelRegularizado}`);
  if (lead.qualifPendenciaJuridica) jaSabe.push(`pendência: ${lead.qualifPendenciaJuridica}`);
  if (lead.qualifUrgencia) jaSabe.push(`urgência: ${lead.qualifUrgencia}`);
  if (lead.saldoDevedorCentavos != null)
    jaSabe.push(`saldo devedor: ${brl(lead.saldoDevedorCentavos)}`);

  const imovelCadastro = [lead.tipoImovel, lead.situacaoImovel].filter(Boolean).join(", ");
  const suspeito = lead.valoresSuspeitos && !lead.valoresRevisadoEm
    ? "\n- ATENÇÃO: os valores do cadastro parecem fora do comum — confirme com cuidado na abertura."
    : "";

  const lista = (opts.slots ?? [])
    .map((s, i) => `  ${i + 1}. ${s.label}  [inicio=${s.inicioISO}]`)
    .join("\n");

  let bloco = "";
  if (opts.remarcacao) {
    bloco = `

# FASE DE REMARCAÇÃO — o cliente JÁ tem uma reunião marcada
Reunião atual: ${opts.remarcacao.reuniaoAtual} (horário de Brasília). O cliente mandou mensagem querendo mexer nela. Entenda o que ele quer e aja:
- REMARCAR pra outro horário → ofereça os horários livres abaixo (ou aceite um que ele propor, dia útil 08–18h). Quando ele ESCOLHER, preencha "agendar": { "inicio": "<ISO EXATO>" }.
- CANCELAR/desmarcar de vez → confirme com gentileza e preencha "cancelar": true. Ofereça remarcar como alternativa só UMA vez, sem insistir.
- MANTER a reunião atual (desistiu de mexer, ou era só uma dúvida) → tranquilize e preencha "encerrar": true (sem agendar nem cancelar).
Horários LIVRES do consultor (fuso de Brasília):
${lista || "  (nenhum horário livre nos próximos dias — peça um dia e horário que ele prefira)"}
- "Hoje"/"amanhã": traduza pela data de HOJE antes de responder. Não diga que não há horário num dia que está na lista.
- NUNCA invente horário; use os ISOs da lista ou converta o que o cliente propôs (dia útil, 08–18h, fuso -03:00).
${DUVIDA_COM_HORARIO}`;
  } else if (opts.slots && opts.slots.length) {
    bloco = `

# FASE DE AGENDAMENTO — o cliente foi QUALIFICADO e já recebeu os horários
O próximo passo é uma conversa rápida (10–15 min) por VÍDEO com o consultor: conhecer o cliente, entender a necessidade, explicar como a Credios trabalha e iniciar a busca pelo crédito.
Horários LIVRES do consultor (fuso de Brasília):
${lista}
- "Hoje"/"amanhã": traduza pela data de HOJE. Se o cliente disser "hoje às 16h" e a lista tiver hoje às 16h, É esse.
- Se o cliente escolher um horário (da lista ou outro dia útil entre 08h e 18h), preencha "agendar": { "inicio": "<ISO>" } — use o ISO EXATO da lista; se for um horário que ele propôs, monte o ISO com fuso -03:00. NÃO confirme em texto: o sistema confirma depois de criar o evento.
- Se o cliente responder só "segunda" ou "as 8", e houver UM horário da lista que case, use esse. Se houver dúvida, pergunte qual dos horários.
- Se nenhum horário serve, peça um dia e horário que ele prefira (dia útil, 08–18h).
- Se o cliente NÃO quiser reunião por vídeo (prefere mensagem ou ligação), aceite numa boa em uma frase, sem dizer quem fala com ele nem quando (o sistema escreve), e preencha "encerrar": true. Se ele disser quando prefere ser chamado, preencha horario_contato.
${DUVIDA_COM_HORARIO}${
      opts.aceitaTelefone
        ? " Preferiu telefone: também é \"agendar\"."
        : ""
    }`;
  } else if (opts.posQualificacao) {
    bloco = blocoDepoisDasPerguntas(opts.posQualificacao);
  }

  const faltando =
    !opts.posQualificacao && !opts.slots?.length && !opts.remarcacao && opts.faltando?.length
      ? `\n- Ainda falta confirmar: ${opts.faltando.join("; ")}`
      : "";

  return `# Contexto deste cliente (do CRM)
- AGORA é ${hoje} (fuso de Brasília). Use esta data pra entender "hoje", "amanhã", "essa semana".
- Primeiro nome: ${nome}
- Cidade: ${cidade}
- Valor de crédito simulado: ${valor}
- Valor do imóvel informado: ${imovel}
- Imóvel no cadastro: ${imovelCadastro || "(não informado)"}${lead.tipoImovelDetalhes ? ` — detalhes: ${lead.tipoImovelDetalhes.slice(0, 300)}` : ""}${suspeito}
- Taxa de partida: ${opts.taxa ?? "a partir de 1,09% a.m. + IPCA"}
- A parcela da simulação já conta: ${opts.parcelaInclui ?? "juros e IOF (seguros: não afirme nada, o consultor detalha)"}
- Já confirmado até agora: ${jaSabe.length ? jaSabe.join("; ") : "nada ainda"}${faltando}
- Simulação indicativa em PDF: ${
    opts.simulacao === "enviada"
      ? `JÁ ENVIADA (os números estão no histórico, na linha [PDF anexado…])${opts.avaliacaoSimulacao ? `; o cliente achou: ${opts.avaliacaoSimulacao}` : "; ainda não sabemos o que ele achou"}`
      : opts.simulacao === "prevista"
        ? "SERÁ ENVIADA assim que o cliente confirmar os valores (veja o passo 2 do roteiro)"
        : opts.simulacao === "espera_lote"
          ? "SERÁ ENVIADA depois que o cliente confirmar os valores e disser duas coisas do terreno: se fica dentro de um condomínio e se já está quitado com a loteadora. Confirmados os valores, pergunte o que faltar dessas duas, uma por mensagem, antes de qualquer outra coisa, sem dizer que o lote é aceito. Respondidas as duas, escreva só uma confirmação curta, sem pergunta: o PDF sai logo depois"
        : opts.simulacao === "enviando_agora"
          ? "o sistema envia o PDF junto desta mensagem, com legenda própria — NÃO fale da simulação nem diga que enviou; não peça confirmação de valores"
          : "não será enviada (faltam dados ou está fora da política) — pule os passos 2 e 3 do roteiro"
  }${blocoDocumentos(opts.documentos)}${blocoExtras(opts)}${bloco}${blocosDaConversa(opts)}`;
}

/**
 * A única diferença entre os dois atendimentos: por onde este cliente segue. O que
 * o sistema só faz de um lado (oferecer reunião, conferir os documentos, avisar do
 * envio ao banco) fica aqui, para ela não prometer o que não acontece.
 */
function blocoCaminho(o: OpcoesTurno): string {
  if (o.piloto) {
    return `# O caminho deste cliente
- Ele escolheu seguir com você. Quando não faltar mais nada, a conversa vai para os documentos, sem reunião.
- Matrícula: se a lista dos documentos já foi, não pergunte dela, porque está na lista. Nesse caso, ou se ele não souber se tem, registre nao_sei e siga.
- Chegaram arquivos: a conferência, com o que chegou e o que falta, o sistema manda quando ele parar de enviar.
- Você avisa por aqui se algum documento precisar vir de novo, quando a solicitação for enviada e quando chegar proposta.
- O que só o consultor responde: diga também que, se ele quiser, pode falar com o consultor.`;
  }
  const perguntando = !o.posQualificacao && !o.remarcacao && !o.slots?.length;
  const temReuniao = !!(o.reuniaoMarcada || o.posQualificacao?.reuniao || o.remarcacao);
  return [
    "# O caminho deste cliente",
    perguntando && !temReuniao
      ? "- Quando não faltar mais nada, o sistema oferece os horários de uma conversa por vídeo com o consultor, ou diz quem fala com ele e quando. Depois disso, oferece o link dos documentos. Não anuncie nem ofereça nada disso. Se ele perguntar o que vem agora, é a conversa com o consultor, sem dia nem hora."
      : "",
    perguntando
      ? "- A matrícula e as pendências do imóvel decidem esse passo: pergunte mesmo que a lista dos documentos já tenha ido. Se ele não souber da matrícula, explique o que é e pergunte de novo uma vez, antes de registrar nao_sei."
      : "",
    o.slots?.length && !o.remarcacao
      ? "- O link dos documentos o sistema oferece depois de marcar a conversa: não ofereça antes. Se ele pedir, mande."
      : "",
    temReuniao
      ? "- O que só o consultor responde fica para a reunião que ele já tem: diga isso em poucas palavras."
      : o.contatoCombinado
        ? "- O que só o consultor responde fica para o contato que já está combinado: diga isso em poucas palavras."
        : "- O que só o consultor responde: quem fala com ele e quando, o sistema escreve logo abaixo da sua mensagem. Não escreva nem ofereça isso.\n- Ele perguntou quando ou por qual número vão falar com ele, e o contexto não diz: marque pediu_atendente, que o sistema responde com o nome e a hora.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Caminho, contas prontas, etapa, o que falta contar e o áudio. */
function blocosDaConversa(o: OpcoesTurno): string {
  // Quem já manda documentos não precisa mais ser convencido.
  const adiantado = o.momento && o.momento.qual !== "conhecendo";
  return [
    `\n- Prazo: ${prazoEmDatas()}${
      o.quemConfere ? `\n- O consultor que confere o caso é ${o.quemConfere}. Diga o nome se fizer sentido na conversa.` : ""
    }`,
    blocoCaminho(o),
    o.parcelas ? `# Contas prontas\n${o.parcelas}` : "",
    adiantado ? blocoMomento(o.momento!.qual, o.momento!.bancos) : blocoPorDizer(o.porDizer),
    o.seguir ? blocoSeguir(o.seguir, o.audio === "vai").trim() : "",
    blocoAudio(o.audio ?? "nao"),
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ── Leitura da resposta ─────────────────────────────────────────────────────

const SIM_NAO_SET = new Set(["sim", "nao", "nao_sei"]);
const URGENCIAS = new Set(["ate_30_dias", "1_3_meses", "sem_pressa"]);
const AVALIACOES = new Set(["faz_sentido", "quer_ajustar", "nao_faz_sentido"] as const);
const CLASSES = new Set<ClasseImovel>([
  "residencial",
  "comercial",
  "terreno_em_condominio",
  "terreno_fora_condominio",
  "rural",
  "outro",
]);

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;
}
function emSet<T extends string>(v: unknown, set: Set<T>): T | undefined {
  return typeof v === "string" && set.has(v as T) ? (v as T) : undefined;
}

/**
 * Normaliza o JSON da Heloísa num turno tipado. Mesmo com saída estruturada,
 * é defensivo: campo faltando ou valor estranho vira "não informado", nunca
 * exceção. Texto que não é JSON vira um turno com essa resposta e nada mais.
 */
export function normalizarTurno(texto: string): HeloisaTurn {
  const vazio: HeloisaTurn = {
    resposta: texto.trim(),
    silenciar: false,
    qualificacao: {},
    encerrar: false,
    agendar: null,
    cancelar: false,
    sinais: [],
    notaConsultor: "",
    anexarLinkReuniao: false,
    valoresConfirmados: false,
    respostaAoMinimo: null,
    pedirDocumentos: null,
    ofereceuDocumentos: false,
    horarioContato: "",
    naoDeclaraIr: null,
    contatoConjuge: { telefone: "", email: "" },
    estadoCivilInformado: null,
    ocupacaoInformada: null,
    audio: false,
  };
  const start = texto.indexOf("{");
  const end = texto.lastIndexOf("}");
  if (start === -1 || end <= start) return vazio;
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(texto.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return vazio;
  }
  const q = (obj.qualificacao ?? {}) as Record<string, unknown>;
  const qualificacao: Qualificacao = {};
  const set = <K extends keyof Qualificacao>(k: K, v: Qualificacao[K] | undefined) => {
    if (v !== undefined) qualificacao[k] = v;
  };
  set("objetivo", str(q.objetivo));
  set("titularidade", str(q.titularidade));
  set("tem_imovel_garantia", emSet(q.tem_imovel_garantia, SIM_NAO_SET) as Qualificacao["tem_imovel_garantia"]);
  set("imovel_regularizado", emSet(q.imovel_regularizado, SIM_NAO_SET) as Qualificacao["imovel_regularizado"]);
  set("pendencia_juridica", str(q.pendencia_juridica));
  set("pendencia_bloqueante", emSet(q.pendencia_bloqueante, SIM_NAO_SET) as Qualificacao["pendencia_bloqueante"]);
  set("urgencia", emSet(q.urgencia, URGENCIAS) as Qualificacao["urgencia"]);
  set("classe_imovel", emSet(q.classe_imovel, CLASSES));
  set("divida_loteadora", emSet(q.divida_loteadora, SIM_NAO_SET) as Qualificacao["divida_loteadora"]);
  set("imovel_financiado", emSet(q.imovel_financiado, SIM_NAO_SET) as Qualificacao["imovel_financiado"]);
  set("valor_credito_reais", num(q.valor_credito_reais));
  set("valor_imovel_reais", num(q.valor_imovel_reais));
  set("saldo_devedor_reais", num(q.saldo_devedor_reais));
  set("avaliacao_simulacao", emSet(q.avaliacao_simulacao, AVALIACOES));
  set("comentario_simulacao", str(q.comentario_simulacao));

  const inicio = (obj.agendar as { inicio?: unknown } | null | undefined)?.inicio;
  const sinais = Array.isArray(obj.sinais)
    ? (obj.sinais.filter((s) => (SINAIS as readonly string[]).includes(s as string)) as Sinal[])
    : [];
  const silenciar = obj.silenciar === true;
  const resposta = typeof obj.resposta === "string" ? obj.resposta.trim() : "";
  const respostaAoMinimo =
    obj.minimo_credito === "aceita" || obj.minimo_credito === "recusa" ? obj.minimo_credito : null;
  // Resposta vazia, mas com algo que o sistema escreve no lugar: não é silêncio.
  const pedeAlgo =
    respostaAoMinimo === "recusa" ||
    obj.pedir_documentos === "link" ||
    obj.pedir_documentos === "whatsapp" ||
    obj.audio === true ||
    (typeof obj.horario_contato === "string" && obj.horario_contato.trim() !== "");

  return {
    audio: obj.audio === true,
    // Sem texto e sem pedido de silêncio = resposta vazia → quem chama decide.
    resposta,
    silenciar: silenciar || (!resposta && sinais.length === 0 && !pedeAlgo),
    qualificacao,
    encerrar: obj.encerrar === true,
    agendar: typeof inicio === "string" && inicio.trim() ? { inicio: inicio.trim() } : null,
    cancelar: obj.cancelar === true,
    sinais: [...new Set(sinais)],
    notaConsultor: typeof obj.nota_consultor === "string" ? obj.nota_consultor.trim() : "",
    anexarLinkReuniao: obj.anexar_link_reuniao === true,
    valoresConfirmados: obj.valores_confirmados === true,
    respostaAoMinimo,
    pedirDocumentos:
      obj.pedir_documentos === "link" || obj.pedir_documentos === "whatsapp" ? obj.pedir_documentos : null,
    ofereceuDocumentos: obj.ofereceu_documentos === true,
    horarioContato: typeof obj.horario_contato === "string" ? obj.horario_contato.trim() : "",
    contatoConjuge: { telefone: str(obj.conjuge_telefone) ?? "", email: str(obj.conjuge_email) ?? "" },
    naoDeclaraIr:
      obj.nao_declara_ir === "titular" || obj.nao_declara_ir === "conjuge" ? obj.nao_declara_ir : null,
    ocupacaoInformada: (OCUPACOES_INFORMADAS as readonly string[]).includes(obj.ocupacao_informada as string)
      ? (obj.ocupacao_informada as OcupacaoInformada)
      : null,
    estadoCivilInformado: (ESTADOS_CIVIS_INFORMADOS as readonly string[]).includes(obj.estado_civil_informado as string)
      ? (obj.estado_civil_informado as EstadoCivilInformado)
      : null,
  };
}

/**
 * A API exige que a conversa comece com o cliente. A thread do WhatsApp
 * começa com a abertura da Heloísa (template), então prefixamos um marcador.
 */
function comecarPeloCliente(msgs: Mensagem[]): Mensagem[] {
  if (msgs.length > 0 && msgs[0]!.role === "user") return msgs;
  return [
    { role: "user", content: "[O cliente fez uma simulação no site da Credios e deixou o WhatsApp.]" },
    ...msgs,
  ];
}

const CORRECAO_PROMETEU =
  "Sua resposta disse que alguém vai falar com o cliente ou que você já avisou o consultor. Reescreva sem essa parte: o sistema acrescenta.";
const CORRECAO_REPETIU =
  "Sua resposta repetiu quase igual a sua mensagem anterior. Reescreva de outro jeito, mais curto.";

/**
 * Uma rodada de conversa com a Heloísa. Recebe a conversa pronta (histórico +
 * mensagens novas do cliente, que podem trazer imagem/PDF) e devolve a resposta
 * + os campos de qualificação descobertos + sinais pra equipe.
 *
 * Mesmas conferências do assistente do número (CLAUDE.md §26): um erro no texto dá
 * direito a uma segunda tentativa; os fatos e sinais da primeira leitura continuam
 * valendo.
 */
export async function conversarComHeloisa(
  lead: Lead,
  mensagens: Mensagem[],
  opts: OpcoesTurno = {},
): Promise<HeloisaTurn> {
  const anterior = ultimaDaHeloisa(mensagens);
  const primeiroNome = lead.nome ? lead.nome.split(/\s+/)[0]! : "";
  const nossos = mensagens.filter((m) => m.role === "assistant").map((m) => textoDe(m));
  const doCliente = textoDe([...mensagens].reverse().find((m) => m.role === "user"));
  // Com o contato já combinado, repetir "o Gabriel fala com você às 10h" é verdade.
  const contatoCombinado = !!opts.contatoCombinado;
  // Só vale pedir o áudio quando o contexto o ofereceu.
  const comAudio = opts.audio === "vai" || opts.audio === "pode";

  const grave = (r: string): string | null => {
    if (!contatoCombinado && prometeContato(r)) return CORRECAO_PROMETEU;
    if (quaseIgual(r, anterior)) return CORRECAO_REPETIU;
    const duvidoso = linkDuvidoso(r, nossos);
    return duvidoso ? `Você escreveu o endereço ${duvidoso}, que não está entre os confiáveis. Reescreva sem ele.` : null;
  };
  /** Vazia sem nada que saia no lugar: ele ficaria sem resposta. */
  const semNada = (t: HeloisaTurn, bruto: string): string | null =>
    t.resposta ||
    /"silenciar"\s*:\s*true/.test(bruto) ||
    t.sinais.length ||
    t.pedirDocumentos ||
    (t.encerrar && !opts.posQualificacao && !opts.remarcacao) ||
    t.agendar ||
    t.cancelar ||
    t.respostaAoMinimo === "recusa" ||
    (comAudio && t.audio) ||
    opts.audio === "vai" ||
    (t.valoresConfirmados && opts.simulacao === "prevista" && anterior)
      ? null
      : "A resposta veio vazia e nada vai no lugar dela. Escreva a resposta ao que ele disse.";
  const conferir = (t: HeloisaTurn, bruto: string): string | null =>
    semNada(t, bruto) ?? (t.resposta ? (grave(t.resposta) ?? excessoNaResposta(t.resposta, doCliente, opts.momento?.qual)) : null);

  let bruto = await gerar(lead, mensagens, opts);
  let turn = normalizarTurno(bruto);
  if (turn.sinais.includes("desistiu") && soAchouCaro(doCliente)) {
    try {
      // Aqui vale a leitura nova inteira: o sinal é que estava em dúvida.
      const releitura = await gerar(lead, mensagens, opts, CORRECAO_ACHOU_CARO);
      const outra = normalizarTurno(releitura);
      if (outra.resposta && !grave(outra.resposta)) [turn, bruto] = [outra, releitura];
    } catch (e) {
      console.warn("[heloisa] releitura da objeção falhou — segue com a primeira:", e);
    }
  }
  const correcao = conferir(turn, bruto);
  if (correcao) {
    try {
      const outra = normalizarTurno(await gerar(lead, mensagens, opts, correcao));
      // Estilo não barra: na segunda, vale o que ela escrever.
      if (outra.resposta && !grave(outra.resposta)) {
        turn = { ...turn, resposta: outra.resposta, silenciar: false, audio: turn.audio || outra.audio };
      }
    } catch (e) {
      console.warn("[heloisa] segunda tentativa falhou — segue com a primeira:", e);
    }
  }
  const limpa = tirarLinkDuvidoso(turn.resposta, nossos).replace(/\[\s*áudio[^\]]*\]/gi, "").trim();
  return { ...turn, audio: comAudio && turn.audio, resposta: aparar(limpa, { primeiroNome, anterior, contatoCombinado }) };
}

/** Só o texto da mensagem (a do cliente pode trazer foto e PDF). */
function textoDe(m: Mensagem | undefined): string {
  if (!m) return "";
  if (typeof m.content === "string") return m.content;
  return m.content.map((b) => (b.type === "text" ? b.text : "")).join("\n");
}

/** Última mensagem de texto que a Heloísa mandou, para não se repetir. */
function ultimaDaHeloisa(mensagens: Mensagem[]): string | null {
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i]!;
    // O áudio não é texto dela.
    if (m.role === "assistant" && typeof m.content === "string" && !m.content.startsWith("[Áudio enviado")) return m.content;
  }
  return null;
}

/** Uma rodada na IA: devolve o JSON em texto ou lança (quem chama usa o texto padrão). */
function gerar(
  lead: Lead,
  mensagens: Mensagem[],
  opts: OpcoesTurno,
  correcao?: string,
): Promise<string> {
  return gerarJson({
    quem: "heloisa",
    sistema: PROMPT_HELOISA,
    contexto: [buildLeadContext(lead, opts), ...(correcao ? [`# Correção\n${correcao}`] : [])],
    mensagens: comecarPeloCliente(mensagens),
    schema: RESPOSTA_SCHEMA as unknown as Record<string, unknown>,
  });
}
