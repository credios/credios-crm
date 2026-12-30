import { eq } from "drizzle-orm";

import type { InferSelectModel } from "drizzle-orm";
import { leads, users } from "../../../db/schema";
import { db } from "@/lib/db";
import { temDonoNaEntrada } from "@/lib/leads/perfil";
import { CREDITO_LIMITE_GABRIEL_CENTAVOS } from "@/lib/agenda/prequal";
import { comArtigo, telefoneNaFrase, type QuemFala } from "@/lib/promessas/texto";
import { consultorDeCobertura } from "@/lib/routing/cobertura";
import type { Slot } from "@/lib/calendar/disponibilidade";
import type { FatosQualificacao, RecusaImovel } from "@/lib/sdr/qualificacao";
import { perguntaAdiantarDocumentos } from "@/lib/documentos/essenciais";
import type { Qualificacao } from "@/lib/whatsapp/heloisa";

type Lead = InferSelectModel<typeof leads>;

// Roteamento (pós-qualificação): ≥ R$ 400k → Gabriel; < R$ 400k → Rodrigo.
const CREDITO_LIMITE_CENTAVOS = 40_000_000;
const EMAIL_ALTO = "gabriel.meirelles@credios.com.br";
const EMAIL_PADRAO = "rodrigo@credios.com.br";

/**
 * Flag de segurança do SDR. DESLIGADO por padrão → o bot se comporta exatamente
 * como hoje. Liga globalmente com SDR_AGENDAMENTO=on, ou só pra números de teste
 * (lista separada por vírgula em SDR_TESTE_PHONES) — pra validar isolado.
 */
export function sdrAtivo(phone: string): boolean {
  if (process.env.SDR_AGENDAMENTO === "on") return true;
  const alvo = phone.replace(/\D/g, "").slice(-8);
  if (alvo.length < 8) return false;
  return (process.env.SDR_TESTE_PHONES ?? "")
    .split(",")
    .map((p) => p.replace(/\D/g, "").slice(-8))
    .filter((p) => p.length === 8)
    .includes(alvo);
}

const simNao = (v: string | null | undefined): boolean | null =>
  v === "sim" ? true : v === "nao" ? false : null;

const centavos = (reais: number | undefined): number | undefined =>
  reais == null ? undefined : Math.round(reais * 100);

/** Junta os fatos do cadastro com o que a IA capturou nesta troca (e o persistido). */
export function montarFatos(lead: Lead, q: Qualificacao): FatosQualificacao {
  const reg = (q.imovel_regularizado ?? lead.qualifImovelRegularizado ?? null) as
    | "sim"
    | "nao"
    | "nao_sei"
    | null;
  return {
    // Valor corrigido pelo cliente na conversa vale mais que o do simulador.
    valorCreditoCentavos: centavos(q.valor_credito_reais) ?? lead.valorCreditoCentavos,
    valorImovelCentavos: centavos(q.valor_imovel_reais) ?? lead.valorImovelCentavos,
    saldoDevedorCentavos: centavos(q.saldo_devedor_reais) ?? lead.saldoDevedorCentavos,
    situacaoImovel: lead.situacaoImovel,
    tipoImovel: lead.tipoImovel,
    detalhesImovel: lead.tipoImovelDetalhes ?? null,
    rendaMensalCentavos: lead.rendaMensalCentavos ?? null,
    rendaConjugeCentavos: lead.conjugeCompoeRenda ? (lead.conjugeRendaCentavos ?? 0) : 0,
    temImovelGarantia: simNao(q.tem_imovel_garantia ?? lead.qualifTemImovelGarantia),
    imovelRegularizado: reg,
    pendenciaBloqueante: simNao(q.pendencia_bloqueante ?? lead.qualifPendenciaBloqueante),
    pendenciaNaoSabe: (q.pendencia_bloqueante ?? lead.qualifPendenciaBloqueante) === "nao_sei",
    classeImovel: q.classe_imovel ?? null,
    dividaLoteadora: q.divida_loteadora ?? null,
    imovelFinanciado: simNao(q.imovel_financiado),
  };
}

export type ConsultorSel = { id: string; email: string; nome: string };

async function userPorEmail(email: string): Promise<ConsultorSel | null> {
  const [u] = await db
    .select({ id: users.id, email: users.email, nome: users.nome, ativo: users.ativo })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return u && u.ativo ? { id: u.id, email: u.email, nome: u.nome } : null;
}

/** Escolhe o consultor por valor do crédito (com fallback pro outro se inativo). */
export async function escolherConsultor(
  valorCreditoCentavos: number | null,
): Promise<ConsultorSel | null> {
  const cobertura = await consultorDeCobertura();
  if (cobertura) return cobertura;
  const alto = (valorCreditoCentavos ?? 0) >= CREDITO_LIMITE_CENTAVOS;
  return (
    (await userPorEmail(alto ? EMAIL_ALTO : EMAIL_PADRAO)) ??
    (await userPorEmail(alto ? EMAIL_PADRAO : EMAIL_ALTO))
  );
}

/**
 * Quem cuida deste lead. AA, A e B têm dono desde a criação e ele não muda pela
 * régua de valor; dono escolhido À MÃO também não (a Heloísa continua
 * atendendo depois de uma troca manual e não pode desfazê-la). Nos dois casos
 * vale o consultor atribuído; sem ele, a régua de valor.
 */
export async function consultorParaLead(lead: {
  perfilLead: string | null;
  consultorId: string | null;
  atribuidoPor: string | null;
  valorCreditoCentavos: number | null;
}): Promise<ConsultorSel | null> {
  const cobertura = await consultorDeCobertura();
  if (cobertura) return cobertura;
  if (lead.consultorId && (temDonoNaEntrada(lead.perfilLead) || lead.atribuidoPor)) {
    const atual = await consultorDoLead(lead.consultorId);
    if (atual) return atual;
  }
  if (temDonoNaEntrada(lead.perfilLead)) {
    const alto = (lead.valorCreditoCentavos ?? 0) >= CREDITO_LIMITE_GABRIEL_CENTAVOS;
    return escolherConsultor(alto ? CREDITO_LIMITE_CENTAVOS : 0);
  }
  return escolherConsultor(lead.valorCreditoCentavos);
}

/** Em quem marcar reunião: a cobertura temporária, se houver; senão o do lead. */
export async function consultorDaAgenda(consultorId: string): Promise<ConsultorSel | null> {
  return (await consultorDeCobertura()) ?? (await consultorDoLead(consultorId));
}

/** Consultor já atribuído ao lead (pra alertas). */
export async function consultorDoLead(consultorId: string): Promise<ConsultorSel | null> {
  const [u] = await db
    .select({ id: users.id, email: users.email, nome: users.nome })
    .from(users)
    .where(eq(users.id, consultorId))
    .limit(1);
  return u ?? null;
}

// ── Mensagens (texto livre — vão na janela de 24h, sem template) ──────────────

/**
 * O consultor assumiu: único aviso da Heloísa. Precisa deixar claro com quem o
 * cliente fala dali em diante e por onde, para ele não insistir neste número
 * (owner, 25/12/2026).
 */
export function msgConsultorAssumiu(
  primeiroNome: string,
  quem: QuemFala | null,
  jaSeApresentou: boolean,
): string {
  const ola = `Oi${primeiroNome ? `, ${primeiroNome}` : ""}!`;
  const intro = jaSeApresentou ? ola : `${ola} Aqui é a Heloísa, assistente virtual da Credios.`;
  if (!quem) {
    return `${intro} O seu atendimento agora é com a nossa equipe de consultoria, que já está em contato com você e vai seguir até o fim. Já passei a sua mensagem para a equipe, e a resposta vem de lá 🙂`;
  }
  const nome = comArtigo(quem);
  return [
    `${intro} O seu atendimento agora é com ${nome}, que já conhece o seu caso e vai acompanhar você até o fim.${quem.numero ? " As próximas mensagens podem ir direto para lá:" : ""}`,
    quem.numero ? contatoDoConsultor(quem) : null,
    quem.numero
      ? `Já passei esta mensagem para ${nome} 🙂`
      : `Já passei a sua mensagem para ${nome}, e a resposta vem de lá 🙂`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Já ouviu que o atendimento é do consultor e quer mudar a reunião. */
export function msgMudarReuniaoComConsultor(quem: QuemFala | null): string {
  if (!quem?.numero) {
    return `Já avisei ${quem ? comArtigo(quem) : "o consultor"} que você quer mudar a reunião. A combinação do novo horário é direto entre vocês 🙂`;
  }
  return `Para mudar a reunião, é só combinar direto com ${comArtigo(quem)}. Já deixei avisado que você quer mudar:\n\n${contatoDoConsultor(quem)}`;
}

/** Número escrito e link que abre a conversa. */
function contatoDoConsultor(quem: QuemFala): string {
  return `WhatsApp ${quem.artigo ? `d${quem.artigo} ` : "de "}${quem.nome}: ${telefoneNaFrase(quem.numero ?? "")}\nhttps://wa.me/${quem.numero}`;
}

/** `depoisDaResposta`: a Heloísa acabou de responder a ele, e o agradecimento sobraria. */
export function msgOfertaHorarios(primeiroNome: string, slots: Slot[], depoisDaResposta = false): string {
  const lista = slots.map((s) => `• ${s.label}`).join("\n");
  return [
    `${depoisDaResposta ? "" : `Obrigada, ${primeiroNome}! Já tenho o que preciso 🙂 `}O próximo passo é uma conversa por vídeo com o nosso consultor, de 10 a 15 minutos, para ele entender o seu caso e começar a busca pelo crédito.`,
    `Tenho estes horários:\n${lista}`,
    "Qual fica melhor para você? Se preferir outro horário, é só me dizer.",
  ].join("\n\n");
}

/** Reunião marcada. O próximo passo é a pergunta dos documentos (sem link solto). */
export function msgConfirmacao(
  rotulo: string,
  meetLink: string | null,
  perguntarDocs = true,
  /** Pediu ligação em vez de vídeo: quem liga. O link do vídeo não vai, para não confundir. */
  porTelefone: QuemFala | null = null,
): string {
  if (porTelefone) {
    const numero = porTelefone.numero ? `, por este número: ${telefoneNaFrase(porTelefone.numero)}` : "";
    return `Agendado! ✅ ${rotulo} (horário de Brasília), por telefone. Quem liga para você é ${comArtigo(porTelefone)}${numero}. O convite que chega no seu e-mail traz um link de vídeo, mas você não precisa usar.`;
  }
  const link = meetLink ? `\nLink da videochamada: ${meetLink}` : "";
  const confirmacao = `Agendado! ✅ ${rotulo} (horário de Brasília). Você vai receber o convite no seu e-mail.${link}`;
  return perguntarDocs ? [confirmacao, perguntaAdiantarDocumentos(true)].join("\n\n") : confirmacao;
}

/**
 * Fecho da fila manual. `contato` = quem fala com ele e quando
 * (contato-prometido.ts). Com `ofertarDocs`, pergunta se o cliente quer adiantar
 * os documentos essenciais. Sem: é o caso que já sabemos que dificilmente
 * avança (valor, LTV, renda) — pedir documento e recusar depois irritava o
 * cliente (auditoria 26/11/2026).
 */
export function msgManual(primeiroNome: string, ofertarDocs: boolean, contato: string, resposta = ""): string {
  const saud = resposta
    ? `${resposta}\n\nJá tenho os seus dados. ${contato}`
    : `Obrigada${primeiroNome ? `, ${primeiroNome}` : ""}! Já tenho os seus dados. ${contato}`;
  return ofertarDocs ? [saud, perguntaAdiantarDocumentos(false)].join("\n\n") : saud;
}

const RE_PERGUNTA =
  /\?|(^|\n)\s*(e |mas |ent[ãa]o |s[óo] )?(qual|quais|quanto|quantos|quando|como|onde|quem|por ?que|o que|posso|pode|d[áa] (pra|para)|precisa|tem como|ser[áa] que)\b|\be agora\b|\bo que acontece\b/i;
const RE_SO_AGRADECE = /^(muito )?(obrigad[ao]|certo|perfeito|entendi|combinado|anotei|anotado|j[áa] (anotei|tenho))\b[^?]{0,60}$/i;

const RE_ANUNCIA_PASSO = /pr[óo]ximo passo|como funciona|\blink\b|vou te (explicar|mandar|mostrar)/i;

/**
 * No fim da qualificação o sistema escreve o próximo passo no lugar da resposta
 * da Heloísa. Se o cliente perguntou algo ou mandou arquivo na última mensagem,
 * o que ela respondeu vem antes: sem isso a pergunta sumia (conversas simuladas
 * de 27/12/2026). Agradecimento solto e oferta do link ficam de fora: o texto do
 * sistema já traz os dois. Sem pergunta nem arquivo, ela só escreve além do
 * agradecimento quando ele trouxe algo que pede resposta ("quero que o consultor
 * me explique isso antes"): esse trecho também fica.
 */
export function respostaAntesDoFecho(
  resposta: string,
  p: { mensagemCliente: string; mandouArquivo?: boolean },
): string {
  const pediuResposta = p.mandouArquivo || RE_PERGUNTA.test(p.mensagemCliente);
  const resto = resposta
    .split(/(?<=[.!?…])\s+/)
    .filter((f) => !RE_SO_AGRADECE.test(f.trim()) && !(f.includes("?") && /\blink\b/i.test(f)))
    .filter((f) => pediuResposta || !RE_ANUNCIA_PASSO.test(f))
    .join(" ")
    .trim();
  return pediuResposta || resto.length >= 40 ? resto : "";
}

/**
 * A resposta dela e o próximo passo (horários, quem vai falar com ele). Pediu os
 * documentos nesta mensagem: a lista entra logo depois da resposta, e o passo
 * sai em outra mensagem. Junto, ele ficava entre "aqui está a lista" e a lista
 * (simulação de 29/12/2026).
 */
export function respostaEPasso(
  resposta: string,
  passo: string,
  pediuDocumentos: boolean,
): { texto: string; depois?: string } {
  return pediuDocumentos
    ? { texto: resposta, depois: passo }
    : { texto: [resposta, passo].filter(Boolean).join("\n\n") };
}

/** Reprovações que documento não resolve → fecho manual SEM pedir documentos. */
export function reprovacaoDispensaDocumentos(reprovados: string[]): boolean {
  return reprovados.some((r) =>
    /crédito abaixo|LTV|não possui imóvel|renda abaixo|saldo devedor/i.test(r),
  );
}

const MOTIVO_RECUSA: Record<RecusaImovel, string> = {
  rural: "hoje a Credios não trabalha com imóvel rural (sítio, chácara ou fazenda) como garantia",
  terreno_fora_condominio:
    "hoje a Credios só aceita terreno como garantia quando ele fica dentro de um condomínio",
  lote_divida_loteadora:
    "hoje a Credios não trabalha com lote que ainda tem dívida com a loteadora. Até a quitação, ele continua vinculado a ela, e isso vale também quando o crédito seria para quitar essa dívida",
};

/** Recusa educada pra imóvel fora da política (ver RecusaImovel). */
export function msgRecusaImovel(primeiroNome: string, recusa: RecusaImovel): string {
  const motivo = MOTIVO_RECUSA[recusa];
  const volta =
    recusa === "lote_divida_loteadora"
      ? "Quando o lote estiver quitado, ou se você tiver outro imóvel"
      : "Se você tiver outro imóvel";
  return [
    `Obrigada por me contar${primeiroNome ? `, ${primeiroNome}` : ""}. Infelizmente, ${motivo}. Por isso, neste momento não vamos conseguir seguir com a sua solicitação.`,
    `${volta}, como casa, apartamento ou imóvel comercial, é só me escrever por aqui que uma pessoa da equipe avalia. Obrigada pela confiança!`,
  ].join("\n\n");
}

/** A IA indicou um horário que não deu pra entender — pede de novo, com a lista. */
export function msgConfirmarHorario(primeiroNome: string, slots: Slot[]): string {
  const lista = slots.length
    ? `\n\nTenho estes:\n${slots.map((s) => `• ${s.label}`).join("\n")}`
    : "";
  return `Só pra eu marcar certinho na agenda${primeiroNome ? `, ${primeiroNome}` : ""}: qual dia e horário fica melhor pra você?${lista}`;
}

export function msgReoferta(slots: Slot[]): string {
  if (!slots.length) {
    return "Esse horário não está disponível 😕 Pode me sugerir outro dia útil, entre 08h e 18h (horário de Brasília)?";
  }
  return `Esse horário não está mais disponível 😕 Tenho estes:\n${slots
    .map((s) => `• ${s.label}`)
    .join("\n")}\n\nQual prefere?`;
}

const PERGUNTA_POR_FALTANTE: [RegExp, string][] = [
  [/possui imóvel/, "Você tem um imóvel (seu, de familiar ou de empresa) pra dar em garantia?"],
  [/condomínio/, "Esse terreno fica dentro de um condomínio?"],
  [/urbana ou rural/, "O imóvel fica em área urbana ou rural?"],
  [/loteadora/, "O lote já está quitado com a loteadora?"],
  [/valor do imóvel/, "Qual o valor aproximado do imóvel?"],
  [/regularizado/, "O imóvel tem matrícula registrada em cartório, em dia?"],
  [/pendência/, "Existe alguma pendência no imóvel, como inventário, ação judicial ou bloqueio?"],
  [/saldo devedor/, "Qual o saldo devedor aproximado do financiamento?"],
];

/**
 * Próxima pergunta do roteiro, determinística — usada quando a Heloísa
 * confirmou os valores esperando o PDF da simulação e ele não saiu (falha no
 * Meta, valor corrigido saiu da política): sem isso a conversa parava num
 * "Perfeito, anotado!" sem pergunta.
 */
export function proximaPerguntaRoteiro(objetivoSabido: boolean, faltando: string[]): string {
  if (!objetivoSabido) return "Me conta: para que você precisa do crédito?";
  for (const f of faltando) {
    const achada = PERGUNTA_POR_FALTANTE.find(([re]) => re.test(f));
    if (achada) return achada[1];
  }
  return "Em quanto tempo você precisa do crédito: até 30 dias, de 1 a 3 meses, ou sem pressa?";
}
