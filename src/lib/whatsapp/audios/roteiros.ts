// O áudio com a voz do Gabriel (clonada no ElevenLabs por ele): um só, explicando
// como a Credios funciona. Texto fixo, gravado uma vez, igual para todos; nada é
// gerado na hora. O arquivo fica em assets/audios/como_funciona.ogg.
//
// Eram seis, em duas versões (28/12/2026). Ele ouviu e ficou só com este: "eles
// ficaram bem robóticos […] a gente tem que ter apenas um áudio muito bom
// explicando como é a Credios e, de resto, evitar áudio e mandar tudo por texto".
// Não crie outro sem ele pedir.
//
// Escrito do jeito que ele fala: frase emendada, "tá?", "aí", "enfim", "a gente",
// retoma o assunto com pronome ("a Credios ela não é um banco").
//
// Vai regravar? ElevenLabs, modelo eleven_v4, voz "Gabriel - Credios"
// (Fylbh9LR48EArITA8vmy), stability 0.3 e similarity 0.75. No texto enviado para
// gravar (não no daqui) entram "[casual, relaxed, thinking out loud]" no começo,
// "[short pause]", "[pause]" e "[exhales]" nas viradas de assunto e uma ou duas
// hesitações ("é... ", "em uns... 7 dias"). Depois:
//   ffmpeg -i voz.mp3 -af "loudnorm=I=-17:TP=-3:LRA=11" -ac 1 -ar 48000 \
//     -c:a libopus -b:a 32k como_funciona.ogg   (até 512 KB: acima disso o
// WhatsApp não mostra como mensagem de voz)
// e troque a duração e GRAVACAO aqui. Fato novo segue a regra de base-credios.ts.

export const AUDIO_ID = "como_funciona";
export type AudioId = typeof AUDIO_ID;

export const AUDIO = {
  titulo: "Como a Credios funciona",
  segundos: 49,
  /** O que ele conta, em uma linha, para quem escreve não repetir. */
  resumo:
    "a Credios não é banco e trabalha com mais de 30 instituições; ele manda os documentos uma vez só; com tudo completo, a aprovação sai em uns 7 dias; ele compara as propostas e só fecha se gostar, sem dever nada; depois vêm a vistoria, o contrato e o dinheiro, de 20 a 40 dias úteis no total",
  texto:
    "Opa, deixa eu te mandar por áudio porque eu acho que fica mais simples. Então, a Credios ela não é um banco, tá? O que a gente faz é trabalhar com vários bancos, com fundo, com fintech, hoje são mais de 30 instituições. Aí em vez de você ter que ir de banco em banco mandando a mesma papelada você manda pra gente uma vez só e a gente corre atrás disso pra você. Depois que a documentação tá completa a aprovação costuma sair em uns 7 dias, mais ou menos, e aí eu te mostro o que veio, você olha com calma, compara, e só fecha se você gostar mesmo. Se não gostar, tranquilo, você não deve nada pra gente. E se gostar, aí tem a vistoria do imóvel, você assina o contrato e o dinheiro cai na conta. Do começo até o fim dá uns 20 a 40 dias úteis, em média, tá? Enfim, é mais simples do que parece. Qualquer dúvida você me fala aqui, tá bom?",
} as const;

/** Como a Heloísa apresenta o áudio: ela é a assistente virtual, a voz é a do Gabriel. */
export const APRESENTACAO = "Vou te mandar um áudio curto do Gabriel, da nossa equipe, que explica como a gente trabalha 👇";
/** Junto do link dos documentos, o que ele quer saber é o que vem depois. */
export const APRESENTACAO_COM_LINK = "E este áudio curto é do Gabriel, da nossa equipe: ele conta como fica daqui para a frente 👇";

/** Os retirados em 28/12/2026 continuam gravados em conversas antigas: aí vale só o texto. */
export function ehAudioId(v: unknown): v is AudioId {
  return v === AUDIO_ID;
}

/** A voz é a do Gabriel: no número de outra pessoa ela não sai. */
export function vozDoDono(nome: string): boolean {
  return /^gabriel\b/i.test(nome.trim());
}

/** Mude junto com o arquivo: o navegador guarda o áudio por 1 hora. */
const GRAVACAO = 3;

/** Endereço do arquivo para ouvir no CRM (só admin). */
export const URL_DO_AUDIO = `/api/admin/whatsapp/audios/${AUDIO_ID}?v=${GRAVACAO}`;

/** Como o áudio fica escrito na conversa do CRM: quem lê sabe o que o cliente ouviu. */
export const CONTEUDO_DO_AUDIO = `🎤 ${AUDIO.texto}`;

export const ARQUIVO_DO_AUDIO = `${AUDIO_ID}.ogg`;
