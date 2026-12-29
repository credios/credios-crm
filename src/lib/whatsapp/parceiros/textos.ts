// Textos fixos da conversa: com as respostas de `base.ts`, são tudo o que a
// Heloísa diz. Regras: frases curtas, uma pergunta por mensagem, sem travessão,
// sem o nome da pessoa, sem elogio vazio. Puro.

import { formatCpfOrCnpj } from "@/lib/formatters/cpf-cnpj";
import { whatsappUrl } from "@/lib/formatters/phone";
import {
  comissaoDaOperacao,
  descreverRegra,
  TABELA_VIGENTE,
} from "@/lib/parceiros/comissao-regras";
import type { ContatoRelacionamento } from "@/lib/portal-parceiro/contato";

import { reaisFalados } from "./base";
import type { ErroCampo } from "./campos";
import { semAcento } from "./intencao";
import type { CampoColeta, EmDuvida, Produto, SituacaoParceiro } from "./tipos";

export const SAUDACAO = "Oi! Sou a Heloísa, assistente virtual da Credios 👋";

const COMO_FUNCIONA =
  "Você indica o cliente, nós cuidamos do processo, e você recebe uma comissão quando a operação é concluída.";

/** Primeira mensagem. Com o produto já dito, a pergunta fica para depois. */
export function apresentacao(comPergunta: boolean, jaSaudou = false): string {
  const ola = `${jaSaudou ? "" : `${SAUDACAO} `}Que bom ter você por aqui.`;
  return comPergunta
    ? `${ola}\n\nA Credios trabalha com crédito com garantia de imóvel e crédito para condomínios. ${COMO_FUNCIONA}\n\n${perguntaProduto(0)}`
    : `${ola}\n\n${COMO_FUNCIONA}`;
}

export function perguntaProduto(vez: number): string {
  return vez === 0
    ? "Com qual dos dois você quer trabalhar, ou prefere os dois?"
    : "Você quer trabalhar com crédito com garantia de imóvel, crédito para condomínio ou os dois?";
}

export const PERGUNTA_ASSUNTO = "É sobre um crédito para você ou sobre ser parceiro da Credios?";

// ── Remuneração e benefícios: o exemplo é calculado, nunca digitado ─────────

function exemplo(produto: Produto, reais: number): string {
  const c = comissaoDaOperacao(TABELA_VIGENTE[produto], reais * 100);
  return `Numa operação de ${reaisFalados(reais * 100)}, são ${reaisFalados(c.valorCentavos)}.`;
}

const COMISSAO: Record<Produto, () => string> = {
  CGI: () =>
    `No crédito com garantia de imóvel, a comissão é de ${descreverRegra(TABELA_VIGENTE.CGI)}. ${exemplo("CGI", 800_000)}`,
  CONDOMINIO: () =>
    `No crédito para condomínio, a comissão é de ${descreverRegra(TABELA_VIGENTE.CONDOMINIO)}, em qualquer valor. ${exemplo("CONDOMINIO", 300_000)}`,
};

const BENEFICIOS: Record<Produto, string> = {
  CGI: "O seu cliente compara condições de mais de 30 instituições com um só atendimento, e você acompanha cada etapa pelo portal.",
  CONDOMINIO:
    "O crédito é da própria Credios, sem garantia e sem aval do síndico, e o dinheiro vai direto para a conta do condomínio. Também entregamos o resumo da proposta e o modelo de ata para a assembleia.",
};

/** Só do produto escolhido. Quem já ouviu os percentuais recebe só os benefícios. */
export function remuneracao(produto: Produto, jaOuviuComissao = false): string {
  if (!jaOuviuComissao) return `${COMISSAO[produto]()} ${BENEFICIOS[produto]}`;
  return produto === "CGI"
    ? `No crédito com garantia de imóvel, o${BENEFICIOS.CGI.slice(1)}`
    : `No crédito para condomínio, o${BENEFICIOS.CONDOMINIO.slice(1)}`;
}

// ── Canal ───────────────────────────────────────────────────────────────────

export function perguntaCanal(vez: number): string {
  return vez === 0
    ? "Podemos fazer o cadastro por aqui mesmo, em poucos minutos, ou envio o link para você preencher no portal. O que fica melhor?"
    : "Prefere fazer o cadastro por aqui ou pelo link?";
}

export const linkDoCadastro = (url: string) =>
  `Aqui está o seu link para o cadastro:\n${url}\n\nEle vale por 7 dias e já leva o que você me contou. Se preferir terminar por aqui, é só me chamar.`;

export const PERGUNTA_LINK = "O cadastro pelo link ainda não foi concluído. Quer um link novo ou prefere fazer por aqui?";

/** O link já usado ou vencido não pode ser dado como válido. */
export const linkValendo = (expiraEm: Date | null, agora: Date) =>
  expiraEm && expiraEm > agora
    ? "O link que enviei continua valendo. Se preferir fazer o cadastro por aqui, é só me dizer."
    : "O link que enviei já venceu. Quer um novo ou prefere fazer o cadastro por aqui?";

// ── Coleta ──────────────────────────────────────────────────────────────────

const CNPJ_OU_CPF =
  "Para o cadastro, o ideal é um CNPJ de prestação de serviço que já tenha a atividade de intermediação. Se você ainda não tem, pode começar com o CPF.";
const AVISO_VOLUME =
  "Só fica combinado que, se o volume de operações se tornar considerável, vamos precisar de um CNPJ para a nota fiscal.";

export const EXPLICA_DOCUMENTO = `${CNPJ_OU_CPF} ${AVISO_VOLUME}`;

/** Mandou o CPF antes de ouvir a explicação: o combinado vai junto. */
export const AVISO_CPF = `O CPF serve para começar. ${AVISO_VOLUME}`;

/** Já ouviu a explicação e voltou a perguntar. */
export const CNPJ_OU_CPF_CURTO = "Pode ser com o CPF ou com o CNPJ que você já tiver. O cadastro segue dos dois jeitos.";

const USO_DOS_DADOS = "Uso os seus dados só para o cadastro e o contrato:";
export const usoDosDados = (urlPrivacidade: string) => `${USO_DOS_DADOS} ${urlPrivacidade}`;

export function perguntaCampo(
  campo: CampoColeta,
  o: { vez: number; faltaCpf?: boolean; faltaNome?: boolean; faltaUf?: boolean },
): string {
  switch (campo) {
    case "documento":
      return "Qual é o número do CNPJ ou do CPF?";
    case "empresa":
      return "Qual é a razão social da empresa?";
    case "representante":
      if (o.faltaCpf) return "E o CPF de quem assina?";
      if (o.faltaNome) return "Qual é o nome completo de quem assina pela empresa?";
      return "Quem assina pela empresa? Preciso do nome completo e do CPF.";
    case "atividade":
      return "O CNPJ já tem a atividade de intermediação? Pode responder sim, ainda não ou não sei. Isso não impede o cadastro.";
    case "nome":
      return "Qual é o seu nome completo?";
    case "email":
      return o.vez === 0
        ? "Qual é o seu melhor e-mail? É por ele que chegam o acesso ao portal e o contrato."
        : "Qual é o seu e-mail?";
    case "cidade":
      return o.faltaUf ? "Em qual estado fica a cidade?" : "Em qual cidade e estado você atende?";
    case "segmento":
      return "Qual é a sua área de atuação? Por exemplo: corretor de imóveis, imobiliária, contador, advogado, administradora de condomínios ou síndico profissional.";
  }
}

const ERRO: Record<ErroCampo["tipo"], string> = {
  cnpj: "Os números do CNPJ não conferem. Pode me mandar de novo?",
  cpf: "Os números do CPF não conferem. Pode me mandar de novo?",
  cpf_representante: "Os números do CPF de quem assina não conferem. Pode me mandar de novo?",
  email: "O e-mail parece incompleto. Pode me mandar de novo?",
  nome: "Preciso do nome e do sobrenome, como no documento. Pode me mandar completo?",
  nome_representante: "Preciso do nome e do sobrenome de quem assina, como no documento. Pode me mandar completo?",
};

export const erroDoCampo = (e: ErroCampo, anotouOResto: boolean) =>
  `${anotouOResto ? "Anotei o restante. " : ""}${ERRO[e.tipo]}`;

/** Varia para não repetir a mesma palavra a cada resposta. */
export const ANOTADO = ["Anotado.", "Certo.", "Obrigada."] as const;

export const PRECISA_DO_DADO = "Esse dado é necessário para o contrato, então sem ele não consigo concluir por aqui.";
export const AJUDA_COM_O_CAMPO = "Se for mais fácil, posso mandar o link do cadastro ou chamar uma pessoa da equipe.";

/** Gravada com o cadastro. Mudou a frase da autorização, muda a versão. */
export const VERSAO_ACEITE_CONVERSA = "conversa-2026-12-28";

const FICOU_ASSIM = "Ficou assim:";

/** O "sim" a esta mensagem cadastra e autoriza o uso dos dados. */
export function resumo(linhas: string[], corrigido: boolean, urlPrivacidade: string): string {
  return [
    `${corrigido ? "Atualizado." : "Falta só conferir."} ${FICOU_ASSIM}`,
    linhas.join("\n"),
    `Ao responder sim, você autoriza a Credios a usar estes dados para o cadastro e o contrato, conforme a política de privacidade: ${urlPrivacidade}`,
    "Está tudo certo?",
  ].join("\n\n");
}

/** O que cada texto comprova ter dito, para quando a mensagem não chega. */
export const DIZ = {
  resumoDe: (t: string) => t.includes(FICOU_ASSIM),
  avisouDocumento: (t: string) => t.includes(AVISO_VOLUME),
  avisouDados: (t: string) => t.includes(USO_DOS_DADOS),
};

const CORRIGIR: [RegExp, string][] = [
  [/\bcnpj\b/, "o CNPJ certo"],
  [/\bcpf\b/, "o CPF certo"],
  [/\be-?mail\b/, "o e-mail certo"],
  [/\b(?:razao social|empresa)\b/, "a razão social certa"],
  [/\bnome\b/, "o nome certo, completo"],
  [/\b(?:cidade|estado)\b/, "a cidade e o estado certos"],
];

/** O dado que a pessoa disse que está errado, se foi um só. */
export function dadoCitado(texto: string): string | null {
  const citados = CORRIGIR.filter(([re]) => re.test(semAcento(texto)));
  return citados.length === 1 ? citados[0]![1] : null;
}

/** Já disse qual é o dado errado: pede só ele. */
export function perguntaCorrecao(texto: string): string {
  const qual = dadoCitado(texto);
  return qual ? `Pode me mandar ${qual}?` : "O que precisa mudar?";
}

const NOME_DO_DADO: Partial<Record<CampoColeta, string>> = {
  documento: "o documento do cadastro",
  email: "o e-mail do cadastro",
  nome: "o nome do cadastro",
  representante: "os dados de quem assina",
};

/** Valor escrito pela pessoa que só entra com o sim dela. */
export const perguntaDuvida = (d: EmDuvida) =>
  d.troca
    ? `É para trocar ${NOME_DO_DADO[d.campo]} para ${d.campo === "documento" ? formatCpfOrCnpj(d.valor) : d.valor}?`
    : `O e-mail é ${d.valor} mesmo?`;

export const PERGUNTA_CONFIRMACAO = "Se os dados do resumo estiverem certos, responda só *sim*.";

// ── Depois da confirmação ───────────────────────────────────────────────────

/** "Quem cuida do relacionamento com os parceiros é Gabriel Meirelles: link" */
export function contatoRelacionamentoEmTexto(c: ContatoRelacionamento | null): string {
  if (!c) return "";
  const onde = whatsappUrl(c.whatsapp) ?? c.email;
  return `Quem cuida do relacionamento com os parceiros é ${c.nome}: ${onde}`;
}

export function cadastroFeito(email: string, contato: ContatoRelacionamento | null): string {
  return [
    `Cadastro feito! Enviei para ${email} o link para criar a sua senha.`,
    "No primeiro acesso, o contrato já vai estar pronto para você ler e assinar. A chave PIX você cadastra lá também.",
    contatoRelacionamentoEmTexto(contato),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function cadastroSemEmail(contato: ContatoRelacionamento | null): string {
  return [
    "O seu cadastro está salvo. O e-mail com o acesso e o contrato ainda não saiu, e a nossa equipe já foi avisada para enviar em até 1 dia útil.",
    contatoRelacionamentoEmTexto(contato),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Conflito, cadastro de outro telefone, suspenso: não diz o motivo. */
export const CADASTRO_EM_CONFERENCIA =
  "Recebi os seus dados. Uma pessoa da equipe vai conferir o cadastro e falar com você em até 1 dia útil.";

// ── Quem já tem cadastro ────────────────────────────────────────────────────

export function situacaoDoCadastrado(p: SituacaoParceiro, urls: { portal: string; contrato: string }): string {
  if (!p.temSenha) {
    const onde = p.emailMascarado ? `, ${p.emailMascarado}` : "";
    return `O seu cadastro está feito. Falta criar a senha, pelo link que enviamos para o seu e-mail${onde}. Se não chegou, me avise que eu envio de novo.`;
  }
  if (!p.contratoAssinado) {
    return `Falta só a sua assinatura no contrato. É pelo portal, com um código que chega no seu e-mail: ${urls.contrato}`;
  }
  return `O seu acesso ao portal está ativo: ${urls.portal}`;
}

export const COMO_POSSO_AJUDAR = "Como posso ajudar?";

export const PODE_PERGUNTAR = "Se tiver qualquer dúvida sobre a parceria, pode me perguntar por aqui.";

/**
 * Preencheu a página e este número não é o de nenhum cadastro, ou a equipe ainda
 * está conferindo. O texto é o mesmo nos dois casos: não diz se o cadastro existe.
 */
export const JA_SE_CADASTROU =
  "O próximo passo chega no e-mail que você informou no cadastro: por ele você cria a senha do portal e assina o contrato. Se não chegar em alguns minutos, olhe a caixa de spam e me avise.";

/** O convite cria a primeira senha; quem já tem uma recebe o link para trocá-la. */
export const acessoEnviado = (via: "convite" | "senha", email: string | null) =>
  `Enviei o link para ${via === "convite" ? "criar a sua senha" : "redefinir a sua senha"} para o e-mail do seu cadastro${email ? `, ${email}` : ""}. Pode levar alguns minutos, e vale olhar a caixa de spam.`;

/** O número que escreve não é o de nenhum cadastro. */
export const recuperarNoPortal = (url: string) =>
  `Por este número eu não localizo o seu acesso. Com o e-mail do seu cadastro, você cria uma senha nova aqui: ${url}\n\nSe não der certo, me avise que eu chamo uma pessoa da equipe.`;

export const ACESSO_JA_ENVIADO =
  "Acabei de enviar o link para o seu e-mail. Pode levar alguns minutos, e vale olhar a caixa de spam. Se não chegar, me avise.";

export const dadosSoNoPortal = (urlPortal: string) =>
  `Por segurança, não passo dados de clientes nem valores de comissão pelo WhatsApp. No portal você vê a etapa de cada cliente e as suas comissões: ${urlPortal}`;

export const percentualNoPortal = (urlContrato: string) =>
  `Vale o percentual do seu contrato, que está no portal: ${urlContrato}`;

// ── Passar para uma pessoa ──────────────────────────────────────────────────

export type MotivoPessoa =
  | "pedido"
  | "percentual"
  | "reclamacao"
  | "juridico"
  | "entendimento"
  | "alterar_cadastro"
  | "acesso"
  | "cadastro"
  | "exclusao"
  | "credito_condominio"
  | "falha";

const EM_UM_DIA = "Uma pessoa da equipe fala com você em até 1 dia útil.";

export function passarParaPessoa(m: MotivoPessoa, contato: ContatoRelacionamento | null): string {
  const texto: Record<MotivoPessoa, string> = {
    pedido: `Passei a sua conversa para a equipe. ${EM_UM_DIA}`,
    percentual: `Quem trata de percentual é a equipe, e eu não consigo mudar isso por aqui. Passei a sua conversa adiante. ${EM_UM_DIA}`,
    reclamacao: `Sinto muito por isso. Passei a sua mensagem para a equipe. ${EM_UM_DIA}`,
    juridico: `Essa dúvida precisa de uma pessoa da equipe para ser respondida com segurança. Já passei a sua mensagem. ${EM_UM_DIA}`,
    entendimento: `Não estou conseguindo entender bem, então passei a conversa para a equipe. ${EM_UM_DIA}`,
    alterar_cadastro: `Por segurança, só a equipe muda os dados de um cadastro já feito. Já passei para ela. ${EM_UM_DIA}`,
    acesso: `Não consegui enviar o acesso por aqui, então passei para a equipe. ${EM_UM_DIA}`,
    cadastro: `Para seguir com o seu cadastro, preciso passar a conversa para a equipe. ${EM_UM_DIA}`,
    exclusao:
      "Recebi a sua solicitação para apagar os seus dados. A equipe já foi avisada e confirma por aqui em até 1 dia útil.",
    credito_condominio: `O crédito para condomínio é da própria Credios, e quem atende o síndico é a nossa equipe. Já passei o seu contato. ${EM_UM_DIA}`,
    falha: `Tive um problema para concluir por aqui, mas os seus dados estão guardados. Passei para a equipe. ${EM_UM_DIA}`,
  };
  const direto = m === "pedido" || m === "percentual" ? contatoDireto(contato) : "";
  return [texto[m], direto].filter(Boolean).join("\n\n");
}

function contatoDireto(c: ContatoRelacionamento | null): string {
  const url = whatsappUrl(c?.whatsapp);
  return c && url ? `Se preferir, chame direto ${c.nome}, responsável pelo relacionamento com parceiros: ${url}` : "";
}

/** Dúvida fora da base: a equipe responde, e o cadastro continua. */
export const DUVIDA_PARA_A_EQUIPE =
  "Essa eu não sei responder com segurança. Passei a pergunta para a equipe, que responde em até 1 dia útil.";

// ── Outros ──────────────────────────────────────────────────────────────────

const AGRADECIMENTO = ["Por nada!", "Imagina!", "Eu que agradeço!"] as const;
const ANIMACAO = ["Que bom!", "Que ótimo!"] as const;

/**
 * Cumprimento, agradecimento ou conversa leve. `vez` varia a resposta. O que não
 * se reconhece fica sem comentário: "entendi" pareceria concordar.
 */
export function conversa(texto: string, vez: number): string {
  const t = semAcento(texto);
  const periodo = t.match(/\b(bom dia|boa tarde|boa noite)\b/)?.[1];
  const ola = periodo ? `${periodo.charAt(0).toUpperCase()}${periodo.slice(1)}!` : /^(oi+|ola|opa|e ai|hey|alo)\b/.test(t) ? "Oi!" : "";
  const bem = /\b(tudo (bem|bom|certo|joia)|td bem|como (vai|voce esta))\b[^?]*\?/.test(t) ? "Tudo bem por aqui." : "";
  if (ola || bem) return [ola, bem].filter(Boolean).join(" ");
  if (/\b(obrigad[oa]|obg|valeu|vlw|agradec\w+|grat[oa])\b/.test(t)) return AGRADECIMENTO[vez % AGRADECIMENTO.length]!;
  const animada = /\b(k{2,}|(ha){2,}|legal|show|otim[oa]|bacana|adorei|gostei|maravilh\w+|excelente|top)\b/.test(t) && !/\bnao\b/.test(t);
  return animada ? ANIMACAO[vez % ANIMACAO.length]! : "";
}

export const PAROU =
  "Tudo bem. Não vou mais te mandar mensagens por aqui. Se um dia quiser falar com a gente, é só escrever que uma pessoa da equipe responde. Um abraço!";

export const SEM_INTERESSE =
  "Tudo bem. Se mudar de ideia, é só me chamar por aqui. Um abraço!";

export const DEPOIS = "Sem problema. Quando quiser continuar, é só me escrever que eu sigo de onde paramos.";

export const QUER_CREDITO =
  "Para um crédito com garantia de imóvel para você, a simulação é gratuita e leva poucos minutos: https://credios.com.br/simulador\n\nSe quiser seguir com a parceria, é só me dizer.";

export const SEGUINDO = "Vamos seguir de onde paramos.";
export const NAO_ENTENDI = "Não consegui entender a última mensagem.";
export const AUDIO_SEM_TEXTO = "Não consegui ouvir o áudio. Pode me escrever?";
export const ARQUIVO_SEM_TEXTO = "Recebi o arquivo, mas para o cadastro preciso dos dados por escrito.";
export const ARQUIVO_PARA_A_EQUIPE = "Recebi o arquivo. Ele fica guardado aqui, e a equipe consegue ver.";

// ── Lembretes ───────────────────────────────────────────────────────────────

const PARA_PARAR = "Se não quiser mais lembretes, responda PARE.";

export function lembrete(pergunta: string): string {
  return `Oi! O seu cadastro de parceiro ficou pela metade, e o que você já informou está guardado.\n\n${pergunta}\n\n${PARA_PARAR}`;
}

export function lembreteCadastrado(situacao: string): string {
  return `Oi! ${situacao}\n\n${PARA_PARAR}`;
}

export function boasVindas(urlPortal: string, contato: ContatoRelacionamento | null): string {
  return [
    `Contrato assinado! O seu acesso ao portal está liberado: ${urlPortal}`,
    "Por lá você indica clientes, faz simulações e acompanha cada etapa.",
    contatoRelacionamentoEmTexto(contato),
  ]
    .filter(Boolean)
    .join("\n\n");
}
