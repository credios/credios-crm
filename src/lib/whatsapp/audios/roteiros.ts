// Os áudios com a voz do Gabriel (clonada no ElevenLabs por ele, 28/12/2026):
// texto fixo, gravado uma vez, igual para todos. Nada é gerado na hora: o que
// sai com a voz dele é só o que está aqui. Os arquivos ficam em assets/audios.
//
// Escrito do jeito que ele fala, não do jeito que se escreve (pedido dele, a
// partir dos áudios que ele manda aos clientes): frase emendada, "tá?", "aí",
// "enfim", "a gente", retoma o assunto com pronome ("a Credios ela não é um
// banco"). Frase curta com ponto final no fim de cada uma soa como leitura.
//
// Mudou o texto? Grave o arquivo de novo e troque a duração e GRAVACAO: ElevenLabs, modelo
// eleven_v4, voz "Gabriel - Credios" (Fylbh9LR48EArITA8vmy), stability 0.3 e
// similarity 0.75. No texto enviado para gravar (não no daqui) entram:
//   - "[casual, relaxed, thinking out loud]" no começo;
//   - "[short pause]", "[pause]" e "[exhales]" nas viradas de assunto;
//   - uma ou duas hesitações: "é... ", "Então... ", "em uns... 7 dias".
// O modelo faz todas as pausas iguais e curtas; nas viradas, aumente o silêncio
// na edição para 0,55 s (short pause), 0,85 s (pause) e 0,6 s (exhales). Depois:
//   ffmpeg -i voz.wav -af "loudnorm=I=-17:TP=-3:LRA=11" -ac 1 -ar 48000 \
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

export const AUDIOS: Record<AudioId, Audio> = {
  como_funciona: {
    titulo: "Como a Credios funciona",
    resumo:
      "a Credios não é banco, trabalha com mais de 30 instituições, ele manda os documentos uma vez só, aprovação em cerca de 7 dias, compara as propostas sem compromisso, e o caminho até o dinheiro (20 a 40 dias úteis)",
    quando: "ele perguntou como funciona, ou a conversa já engatou e ele ainda não ouviu isso",
    jaPergunta: false,
    segundos: { consultor: 50, heloisa: 54 },
    texto: {
      consultor:
        "Opa, deixa eu te mandar por áudio porque eu acho que fica mais simples. Então, a Credios ela não é um banco, tá? O que a gente faz é trabalhar com vários bancos, com fundo, com fintech, hoje são mais de 30 instituições. Aí em vez de você ter que ir de banco em banco mandando a mesma papelada você manda pra gente uma vez só e a gente corre atrás disso pra você. Depois que a documentação tá completa a aprovação costuma sair em uns 7 dias, mais ou menos, e aí eu te mostro o que veio, você olha com calma, compara, e só fecha se você gostar mesmo. Se não gostar, tranquilo, você não deve nada pra gente. E se gostar, aí tem a vistoria do imóvel, você assina o contrato e o dinheiro cai na conta. Do começo até o fim dá uns 20 a 40 dias úteis, em média, tá? Enfim, é mais simples do que parece. Qualquer dúvida você me fala aqui, tá bom?",
      heloisa:
        "Oi, tudo bem? Aqui é o Gabriel, da Credios. Deixa eu te explicar por áudio como é que a gente trabalha, porque eu acho que fica mais simples. Então, a Credios ela não é um banco, tá? O que a gente faz é trabalhar com vários bancos, com fundo, com fintech, hoje são mais de 30 instituições. Aí em vez de você ter que ir de banco em banco mandando a mesma papelada você manda pra gente uma vez só e a gente corre atrás disso pra você. Depois que a documentação tá completa a aprovação costuma sair em uns 7 dias, mais ou menos, e aí a gente te mostra o que veio, você olha com calma, compara, e só fecha se você gostar mesmo. Se não gostar, tranquilo, você não deve nada pra gente. E se gostar, aí tem a vistoria do imóvel, você assina o contrato e o dinheiro cai na conta. Do começo até o fim dá uns 20 a 40 dias úteis, em média, tá? Enfim, é mais simples do que parece. Qualquer dúvida é só mandar aqui, tá bom? Um abraço.",
    },
  },
  por_que_credios: {
    titulo: "Por que a Credios e quem paga a gente",
    resumo:
      "por que o mesmo pedido recebe propostas diferentes, quem paga a Credios é a instituição, os custos que são da operação (avaliação, cartório, IOF), sem contrato e sem exclusividade",
    quando: "ele perguntou quanto a Credios cobra ou como ela ganha, está vendo outro banco, quer comparar ou hesita em seguir",
    jaPergunta: false,
    segundos: { consultor: 55, heloisa: 57 },
    texto: {
      consultor:
        "Opa, essa é uma dúvida que muita gente tem, deixa eu te explicar por áudio. Cada banco tem a taxa dele e o jeito dele de analisar, então pro mesmo pedido pode vir uma proposta bem boa de um e uma bem mais cara de outro. O que a gente faz é levar pra quem tem mais a ver com o seu caso e buscar a melhor proposta pra você. E aí muita gente me pergunta, tá, mas como é que vocês ganham com isso, né? Quem paga a gente é o banco, é a instituição que fecha a operação. Você não paga nada pra Credios, nem se desistir no meio do caminho. O que tem é o custo da operação mesmo, que é avaliação do imóvel, cartório, IOF, mas isso vem tudo escrito na proposta antes de você assinar qualquer coisa, tá? E outra, você não assina contrato com a gente, não tem exclusividade, nada disso. Pode continuar vendo com outros bancos, sem problema nenhum. Se a nossa for melhor você fecha com a gente, e se não for, tudo certo também. Qualquer coisa me fala, tá?",
      heloisa:
        "Oi, Gabriel aqui, da Credios. Essa é uma dúvida que muita gente tem, então deixa eu te explicar. Cada banco tem a taxa dele e o jeito dele de analisar, então pro mesmo pedido pode vir uma proposta bem boa de um e uma bem mais cara de outro. O que a gente faz é levar pra quem tem mais a ver com o seu caso e buscar a melhor proposta pra você. E aí muita gente me pergunta, tá, mas como é que vocês ganham com isso, né? Quem paga a gente é o banco, é a instituição que fecha a operação. Você não paga nada pra Credios, nem se desistir no meio do caminho. O que tem é o custo da operação mesmo, que é avaliação do imóvel, cartório, IOF, mas isso vem tudo escrito na proposta antes de você assinar qualquer coisa, tá? E outra, você não assina contrato com a gente, não tem exclusividade, nada disso. Pode continuar vendo com outros bancos, sem problema nenhum. Se a nossa for melhor você fecha com a gente, e se não for, tudo certo também. Qualquer coisa é só falar aqui, tá?",
    },
  },
  juros: {
    titulo: "Achou os juros altos",
    resumo:
      "reconhece que a soma assusta e conta o que muda a conta (prazo mais curto, quitar ou adiantar, taxa que só sai na proposta); termina perguntando que parcela ficaria boa",
    quando: "ele achou caro, reclamou dos juros ou somou quanto pagaria no total. Quem só pergunta qual é a taxa recebe a resposta em texto",
    jaPergunta: true,
    segundos: { consultor: 45, heloisa: 47 },
    texto: {
      consultor:
        "Então, sobre os juros, eu vou ser sincero com você, se você somar todas as parcelas de um prazo longo assusta mesmo, eu entendo. Só que você não precisa ficar pagando até o fim, tá? Vamos supor, um contrato de 240 meses, você pode quitar em 36, em 48, pode ir adiantando quando entrar um dinheiro, e aí você tem desconto dos juros que ainda iam vencer. E o prazo muda muito também, quanto mais curto bem menos juros você paga. Ah, e essa taxa da simulação ela é uma estimativa, tá? A sua mesmo a gente só sabe depois da análise, quando vem a proposta, e você não paga nada pra ver. Então vamos fazer o seguinte, me fala mais ou menos quanto de parcela ficaria bom pra você, que aí a gente vê o prazo em cima disso, pode ser?",
      heloisa:
        "Oi, Gabriel aqui, da Credios. Então, sobre os juros, eu vou ser sincero com você, se você somar todas as parcelas de um prazo longo assusta mesmo, eu entendo. Só que você não precisa ficar pagando até o fim, tá? Vamos supor, um contrato de 240 meses, você pode quitar em 36, em 48, pode ir adiantando quando entrar um dinheiro, e aí você tem desconto dos juros que ainda iam vencer. E o prazo muda muito também, quanto mais curto bem menos juros você paga. Ah, e essa taxa da simulação ela é uma estimativa, tá? A sua mesmo a gente só sabe depois da análise, quando vem a proposta, e você não paga nada pra ver. Então vamos fazer o seguinte, fala aqui pra gente mais ou menos quanto de parcela ficaria bom pra você, que aí a gente vê o prazo em cima disso, pode ser?",
    },
  },
  documentos: {
    titulo: "Por que pedimos os documentos",
    resumo:
      "para que servem os documentos, quem vê, que não obriga a contratar, que pode mandar aos poucos e que a matrícula antiga serve para começar",
    quando: "ele perguntou por que pedimos os documentos, tem receio de mandar, ou achou trabalhoso. Quem só pergunta quais são recebe a lista",
    jaPergunta: true,
    segundos: { consultor: 46, heloisa: 47 },
    texto: {
      consultor:
        "Opa, sobre os documentos, deixa eu te explicar por que a gente pede isso tudo, porque eu sei que parece bastante coisa. Imposto de renda, extrato, holerite, é só pra mostrar a sua renda, tá? A matrícula e o IPTU é pra conferir o imóvel. E quem vê isso é só a nossa equipe e as instituições que vão analisar o seu pedido, mais ninguém. Mandar os documentos também não te obriga a fechar nada, então quanto a isso, sem preocupação. E não precisa juntar tudo pra mandar de uma vez não, você vai mandando aos poucos, tira foto com o celular mesmo que já serve. Se você já separou alguma coisa pra outro banco, manda a mesma. E a matrícula, se a que você tem aí for antiga, manda ela mesmo assim que já dá pra gente começar. Agora, se tiver algum que você não sabe onde pega, me fala qual é que eu te ajudo.",
      heloisa:
        "Oi, Gabriel aqui, da Credios. Sobre os documentos, deixa eu te explicar por que a gente pede isso tudo, porque eu sei que parece bastante coisa. Imposto de renda, extrato, holerite, é só pra mostrar a sua renda, tá? A matrícula e o IPTU é pra conferir o imóvel. E quem vê isso é só a nossa equipe e as instituições que vão analisar o seu pedido, mais ninguém. Mandar os documentos também não te obriga a fechar nada, então quanto a isso, sem preocupação. E não precisa juntar tudo pra mandar de uma vez não, você vai mandando aos poucos, tira foto com o celular mesmo que já serve. Se você já separou alguma coisa pra outro banco, manda a mesma. E a matrícula, se a que você tem aí for antiga, manda ela mesmo assim que já dá pra gente começar. Agora, se tiver algum que você não sabe onde pega, fala aqui qual é que a gente te ajuda.",
    },
  },
  confianca: {
    titulo: "Medo de golpe",
    resumo:
      "que é bom desconfiar, quem é a Credios, onde conferir os números oficiais e que nunca pedimos pagamento, senha nem código (o sistema manda o endereço do site por escrito)",
    quando: "ele perguntou se é golpe, se a empresa é séria ou se pode confiar",
    jaPergunta: true,
    segundos: { consultor: 37, heloisa: 39 },
    texto: {
      consultor:
        "Olha, faz bem em perguntar, viu? Tem muito golpe por aí mesmo, então confere tudo com calma. A Credios é uma empresa de Blumenau, Santa Catarina, a gente é correspondente bancário, já são mais de 7 anos trabalhando com isso e já passou de 150 milhões de reais em crédito liberado. No nosso site tem uma página com os números oficiais, eu vou te mandar o endereço aqui embaixo pra você olhar. E uma coisa importante, a gente nunca vai te pedir pagamento, nem senha, nem código, tá? Se alguém te pedir isso falando que é da Credios, não é a gente. Enfim, olha lá com calma e quando quiser a gente continua por aqui, beleza?",
      heloisa:
        "Oi, Gabriel aqui, da Credios. Olha, faz bem em perguntar, viu? Tem muito golpe por aí mesmo, então confere tudo com calma. A Credios é uma empresa de Blumenau, Santa Catarina, a gente é correspondente bancário, já são mais de 7 anos trabalhando com isso e já passou de 150 milhões de reais em crédito liberado. No nosso site tem uma página com os números oficiais, o endereço vai aqui embaixo pra você olhar. E uma coisa importante, a gente nunca vai te pedir pagamento, nem senha, nem código, tá? Se alguém te pedir isso falando que é da Credios, não é a gente. Enfim, olha lá com calma e quando quiser a gente continua por aqui, beleza?",
    },
  },
  proximos_passos: {
    titulo: "Chegou tudo, e agora?",
    resumo: "que chegou tudo e o que acontece até a proposta",
    quando: "o sistema manda sozinho quando a documentação fica completa",
    jaPergunta: false,
    segundos: { consultor: 31, heloisa: 36 },
    texto: {
      consultor:
        "Opa, chegou tudo aqui, viu? Obrigado por mandar. Agora pode deixar com a gente, que essa parte mais chata é nossa. A gente confere os documentos e leva pras instituições que têm mais a ver com o seu caso. A resposta costuma sair em uns 7 dias, é uma média, às vezes vem um pouco antes, às vezes demora um pouquinho mais, tá? Se alguém pedir mais algum documento eu te aviso aqui. E quando chegar a proposta eu te mando, aí você olha com calma, compara, vê o que acha. Até lá, qualquer dúvida é só me chamar. Valeu, um abraço!",
      heloisa:
        "Oi, Gabriel aqui, da Credios. Passando pra te avisar que chegou tudo aqui, viu? Obrigado por mandar. Agora pode deixar com a gente, que essa parte mais chata é nossa. A gente confere os documentos e leva pras instituições que têm mais a ver com o seu caso. A resposta costuma sair em uns 7 dias, é uma média, às vezes vem um pouco antes, às vezes demora um pouquinho mais, tá? Se alguém pedir mais algum documento a gente te avisa aqui. E quando chegar a proposta a gente te manda, aí você olha com calma, compara, vê o que acha. Até lá, qualquer dúvida é só chamar aqui. Valeu, um abraço!",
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

/** Mude junto com qualquer arquivo de assets/audios: o navegador guarda o áudio por 1 hora. */
const GRAVACAO = 2;

/** Endereço do arquivo para ouvir no CRM (só admin). */
export function urlDoAudio(id: AudioId, versao: VersaoAudio): string {
  return `/api/admin/whatsapp/audios/${versao}-${id}?v=${GRAVACAO}`;
}

/** Como o áudio fica escrito na conversa do CRM: quem lê sabe o que o cliente ouviu. */
export function conteudoDoAudio(id: AudioId, versao: VersaoAudio): string {
  return `🎤 ${AUDIOS[id].texto[versao]}`;
}

export function arquivoDoAudio(id: AudioId, versao: VersaoAudio): string {
  return `${versao}-${id}.ogg`;
}
