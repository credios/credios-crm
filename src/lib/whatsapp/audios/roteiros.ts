// Os áudios com a voz do Gabriel (clonada no ElevenLabs por ele, 28/12/2026):
// texto fixo, gravado uma vez, igual para todos. Nada é gerado na hora: o que
// sai com a voz dele é só o que está aqui. Os arquivos ficam em assets/audios.
//
// Mudou o texto? Grave o arquivo de novo e troque a duração: ElevenLabs, modelo
// eleven_v4, voz "Gabriel - Credios" (Fylbh9LR48EArITA8vmy), depois
//   ffmpeg -i voz.mp3 -af "loudnorm=I=-17:TP=-3:LRA=11" -ac 1 -ar 48000 \
//     -c:a libopus -b:a 32k <versao>-<id>.ogg   (até 512 KB: acima disso o
// WhatsApp não mostra como mensagem de voz)
// Fato novo segue a regra de base-credios.ts.

export const AUDIO_IDS = [
  "como_funciona",
  "por_que_credios",
  "juros",
  "documentos",
  "confianca",
  "proximos_passos",
] as const;
export type AudioId = (typeof AUDIO_IDS)[number];

/** Quem está na conversa: o próprio Gabriel (número dele) ou a Heloísa. */
export type VersaoAudio = "consultor" | "heloisa";

type Audio = {
  titulo: string;
  /** O que ele conta, em uma linha, para a IA escolher. */
  resumo: string;
  quando: string;
  /** Termina pedindo uma resposta: a mensagem não leva outra pergunta. */
  jaPergunta: boolean;
  segundos: Record<VersaoAudio, number>;
  texto: Record<VersaoAudio, string>;
};

const COMO_FUNCIONA =
  "Então, em vez de você ir de banco em banco, você manda os documentos uma vez só, e a gente leva o seu caso pras instituições que combinam com ele. Com a documentação completa, a aprovação do crédito costuma sair em cerca de 7 dias. Aí a gente te mostra as propostas que vierem, você compara com calma, e só segue se gostar. Se não gostar de nenhuma, não deve nada pra gente. Gostou, aí vem a vistoria do imóvel, a assinatura do contrato, e o dinheiro na conta. Do começo ao fim, leva em média de 20 a 40 dias úteis.";
const POR_QUE =
  "Cada banco tem a taxa dele, e o jeito dele de analisar. Então o mesmo pedido pode receber propostas bem diferentes. O nosso trabalho é levar o seu caso pra quem combina com ele, e buscar a melhor proposta pra você. E como é que a Credios ganha dinheiro? Quem paga a gente é a instituição que fecha a operação. Você não paga nada pra Credios, nem se desistir. O que existe são os custos da própria operação, como avaliação do imóvel, cartório e IOF, e isso vem por escrito na proposta, antes de você assinar qualquer coisa. Você também não assina contrato com a gente, e não tem exclusividade. Pode continuar procurando por conta própria, sem problema nenhum. Se a nossa proposta for a melhor, você fecha por aqui. Se não for, tudo certo também.";
const JUROS =
  "Se você somar todas as parcelas de um prazo longo, assusta mesmo, vou ser sincero. Só que tem três coisas que mudam bastante essa conta. A primeira é o prazo. Quanto mais curto, bem menos juros você paga. A segunda é que dá pra quitar antes, ou adiantar uma parte quando entrar um dinheiro, com desconto dos juros que ainda não venceram. E a terceira é que a taxa da simulação é uma estimativa. A sua mesmo só sai na proposta, depois da análise, e você não paga nada pra ver essa proposta.";
const DOCUMENTOS =
  "O RG ou a CNH é pra identificar você. Imposto de Renda, extrato e holerite servem pra mostrar a sua renda. E a matrícula e o IPTU são pra conferir o imóvel. Quem vê isso é só a equipe da Credios e as instituições que vão analisar o seu pedido, tá? E mandar os documentos não te obriga a contratar nada. Também não precisa mandar tudo de uma vez. Pode ir mandando aos poucos, foto do celular serve, e se você já separou alguma coisa pra outro banco, dá pra usar a mesma. A matrícula que você tem é antiga? Pode mandar assim mesmo, pra gente começar.";
const CONFIANCA_1 =
  "Olha, é bom desconfiar mesmo, viu? Tem muito golpe por aí, então confere com calma. A Credios é uma empresa de Blumenau, em Santa Catarina. A gente é correspondente bancário, está no mercado há mais de 7 anos, e já passou de 150 milhões de reais em crédito liberado. No nosso site tem uma página com os números oficiais da Credios,";
const CONFIANCA_2 =
  "E guarda uma coisa: a gente nunca vai te pedir pagamento, senha, nem código. Se alguém pedir isso em nome da Credios, não é a gente. Confere lá com calma, e quando quiser, a gente continua por aqui, combinado?";
const PROXIMOS =
  "É uma média, tá? Pode ser um pouco menos ou um pouco mais. Se alguma instituição pedir mais algum documento, a gente te chama por aqui. E quando tiver proposta, você recebe pra olhar com calma, comparar, e decidir. Até lá, qualquer dúvida é só mandar por aqui. Valeu, um abraço!";
const SOU_O_GABRIEL = "Oi, aqui é o Gabriel, da equipe da Credios.";

export const AUDIOS: Record<AudioId, Audio> = {
  como_funciona: {
    titulo: "Como a Credios funciona",
    resumo:
      "a Credios não é banco, trabalha com mais de 30 instituições, ele manda os documentos uma vez só, aprovação em cerca de 7 dias, compara as propostas sem compromisso, e o caminho até o dinheiro (20 a 40 dias úteis)",
    quando: "ele perguntou como funciona, ou a conversa já engatou e ele ainda não ouviu isso",
    jaPergunta: false,
    segundos: { consultor: 44, heloisa: 48 },
    texto: {
      consultor: `Opa, deixa eu te explicar por áudio, que eu acho que fica mais simples. A Credios não é um banco, tá? A gente trabalha com mais de 30 instituições, entre bancos, fundos e fintechs. ${COMO_FUNCIONA} É isso. Se ficou alguma dúvida, pode me perguntar por aqui, tá bom?`,
      heloisa: `Oi, tudo bem? Aqui é o Gabriel, da equipe da Credios. Vou te explicar rapidinho como a gente trabalha, tá? A Credios não é um banco. A gente trabalha com mais de 30 instituições, entre bancos, fundos e fintechs. ${COMO_FUNCIONA} Se ficou alguma dúvida, pode perguntar por aqui mesmo, tá bom? Um abraço!`,
    },
  },
  por_que_credios: {
    titulo: "Por que a Credios e quem paga a gente",
    resumo:
      "por que o mesmo pedido recebe propostas diferentes, quem paga a Credios é a instituição, os custos que são da operação (avaliação, cartório, IOF), sem contrato e sem exclusividade",
    quando: "ele perguntou quanto a Credios cobra ou como ela ganha, está vendo outro banco, quer comparar ou hesita em seguir",
    jaPergunta: false,
    segundos: { consultor: 52, heloisa: 53 },
    texto: {
      consultor: `Deixa eu te contar por áudio como a gente trabalha, que essa é uma dúvida bem comum. ${POR_QUE} Qualquer dúvida, me fala, tá?`,
      heloisa: `${SOU_O_GABRIEL} Deixa eu te contar como a gente trabalha, que essa é uma dúvida bem comum. ${POR_QUE} Qualquer dúvida, é só perguntar por aqui, tá?`,
    },
  },
  juros: {
    titulo: "Achou os juros altos",
    resumo:
      "reconhece que a soma assusta e conta o que muda a conta (prazo mais curto, quitar ou adiantar, taxa que só sai na proposta); termina perguntando que parcela ficaria boa",
    quando: "ele achou caro, reclamou dos juros ou somou quanto pagaria no total. Quem só pergunta qual é a taxa recebe a resposta em texto",
    jaPergunta: true,
    segundos: { consultor: 40, heloisa: 42 },
    texto: {
      consultor: `Deixa eu te falar dos juros por áudio, que eu entendo a sua preocupação. ${JUROS} Então faz o seguinte: me fala um valor de parcela que ficaria bom pra você, e a gente olha o prazo em cima disso, pode ser?`,
      heloisa: `${SOU_O_GABRIEL} Deixa eu te falar dos juros, que eu entendo a sua preocupação. ${JUROS} Então faz o seguinte: fala aqui pra gente um valor de parcela que ficaria bom pra você, e a gente olha o prazo em cima disso, pode ser?`,
    },
  },
  documentos: {
    titulo: "Por que pedimos os documentos",
    resumo:
      "para que serve cada documento, quem vê, que não obriga a contratar, que pode mandar aos poucos e que a matrícula antiga serve para começar",
    quando: "ele perguntou por que pedimos os documentos, tem receio de mandar, ou achou trabalhoso. Quem só pergunta quais são recebe a lista",
    jaPergunta: true,
    segundos: { consultor: 41, heloisa: 44 },
    texto: {
      consultor: `Sobre os documentos, deixa eu te explicar por áudio por que a gente pede. ${DOCUMENTOS} E se tiver dificuldade com algum, me fala qual é, que eu te explico onde conseguir.`,
      heloisa: `${SOU_O_GABRIEL} Sobre os documentos, deixa eu te explicar por que a gente pede. ${DOCUMENTOS} E se tiver dificuldade com algum, é só falar aqui qual é, que a gente te explica onde conseguir.`,
    },
  },
  confianca: {
    titulo: "Medo de golpe",
    resumo:
      "que é bom desconfiar, quem é a Credios, onde conferir os números oficiais e que nunca pedimos pagamento, senha nem código (o sistema manda o endereço do site por escrito)",
    quando: "ele perguntou se é golpe, se a empresa é séria ou se pode confiar",
    jaPergunta: true,
    segundos: { consultor: 35, heloisa: 38 },
    texto: {
      consultor: `${CONFIANCA_1} e eu te mando o endereço aqui por escrito. ${CONFIANCA_2}`,
      heloisa: `${SOU_O_GABRIEL} ${CONFIANCA_1} e o endereço vai aqui por escrito. ${CONFIANCA_2}`,
    },
  },
  proximos_passos: {
    titulo: "Chegou tudo, e agora?",
    resumo: "que chegou tudo e o que acontece até a proposta",
    quando: "o sistema manda sozinho quando a documentação fica completa",
    jaPergunta: false,
    segundos: { consultor: 30, heloisa: 32 },
    texto: {
      consultor: `Opa, chegou tudo, viu? Obrigado por mandar. Agora a parte trabalhosa é com a gente. A gente confere os documentos, e leva o seu caso pras instituições que combinam com ele. A resposta costuma sair em cerca de 7 dias. ${PROXIMOS}`,
      heloisa: `${SOU_O_GABRIEL} Passando pra te dizer que chegou tudo, viu? Obrigado por mandar. Agora a parte trabalhosa é com a gente. A gente leva o seu caso pras instituições que combinam com ele, e a resposta costuma sair em cerca de 7 dias. ${PROXIMOS}`,
    },
  },
};

/** Como a Heloísa apresenta o áudio: ela é a assistente virtual, a voz é a do Gabriel. */
export const APRESENTACAO: Record<AudioId, string> = {
  como_funciona: "Vou te mandar um áudio curto do Gabriel, da nossa equipe, que explica como a gente trabalha 👇",
  por_que_credios: "O Gabriel, da nossa equipe, conta neste áudio como a gente trabalha e quem paga a Credios 👇",
  juros: "O Gabriel, da nossa equipe, fala disso neste áudio 👇",
  documentos: "O Gabriel, da nossa equipe, explica neste áudio por que pedimos cada documento 👇",
  confianca: "O Gabriel, da nossa equipe, responde isso neste áudio 👇",
  proximos_passos: "O Gabriel, da nossa equipe, conta neste áudio o que acontece agora 👇",
};

export function ehAudioId(v: unknown): v is AudioId {
  return typeof v === "string" && (AUDIO_IDS as readonly string[]).includes(v);
}

/** A voz é a do Gabriel: no número de outra pessoa ela não sai. */
export function vozDoDono(nome: string): boolean {
  return /^gabriel\b/i.test(nome.trim());
}

/** Endereço do arquivo para ouvir no CRM (só admin). */
export function urlDoAudio(id: AudioId, versao: VersaoAudio): string {
  return `/api/admin/whatsapp/audios/${versao}-${id}`;
}

/** Como o áudio fica escrito na conversa do CRM: quem lê sabe o que o cliente ouviu. */
export function conteudoDoAudio(id: AudioId, versao: VersaoAudio): string {
  return `🎤 ${AUDIOS[id].texto[versao]}`;
}

export function arquivoDoAudio(id: AudioId, versao: VersaoAudio): string {
  return `${versao}-${id}.ogg`;
}
