import { pontosJaDitos } from "@/lib/whatsapp/base-credios";
import { separarPergunta } from "@/lib/documentos/essenciais";
import { querConferirContato } from "@/lib/whatsapp/guardas";
import type { Momento } from "@/lib/whatsapp/momento";

import { APRESENTACAO, APRESENTACAO_COM_LINK, AUDIO } from "./roteiros";

// Quando o áudio "como a Credios funciona" sai, e o que vai escrito junto. Puro,
// testado em tests/audios-voz.test.ts. Uma vez por cliente, no momento em que
// ele está conhecendo a Credios (owner, 28/12/2026). Fora disso, texto.

/** Horário de Brasília em que uma mensagem de voz não incomoda. */
const DAS = 7;
const ATE = 22;

export type SituacaoAudio = {
  momento: Momento;
  /** Este cliente já recebeu algum áudio nosso, por qualquer número. */
  jaMandou: boolean;
  /** Vezes que ele falou nesta conversa, contando a de agora. */
  rodadas: number;
  /** A partir de qual vez a conversa já engatou (quem atende é que sabe). */
  aPartirDe: number;
  /** O que ele escreveu e está sem resposta. */
  doCliente: string;
  /** Tudo o que ele já escreveu nesta conversa. */
  tudoDele: string;
  /** O que já escrevemos para ele. */
  nossas: string[];
  /** Orientação do consultor para a conversa, quando houver. */
  orientacao?: string;
  /** As perguntas acabaram e vem o "como funciona daqui para a frente": é o assunto do áudio. */
  passagem?: boolean;
  agora: Date;
};

/**
 * "vai": sai junto desta resposta. "pode": quem escreve decide (ele fez uma
 * pergunta, e o áudio só cabe se não atrapalhar a resposta). "nao": texto.
 */
export type DecisaoAudio = "vai" | "pode" | "nao";

const normalizar = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/\s+/g, " ");

const RE_PREFERE_TEXTO =
  /\bnao (consigo|posso|da (para|pra)|tenho como|estou conseguindo|to conseguindo) (te )?(ouvir|escutar|abrir (o )?audio)|\bnao (ouco|escuto|gosto d[eo]|quero|abre|abriu|mand[ae]|envi[ae]) (o |os |nenhum |mais )?audios?\b|\bprefiro (por |que )?(escrev\w+|escrito|texto|ler|mensagem escrita)\b|\b(manda|mande|escreve|escreva|responde|responda|pode ser|so) (so )?(por|em|no) (texto|escrito)\b|\bsem audios?\b|\bsou surd|\bdeficien\w+ auditiv/;
const RE_ORIENTACAO_SEM_AUDIO = /\bsem audios?\b|\bnao (mand\w+|envi\w+|us\w+) (nenhum |mais )?(o |os )?audios?\b/;

/** Ele não pode ou não quer ouvir: a conversa segue só por escrito. */
export function prefereTexto(texto: string): boolean {
  return RE_PREFERE_TEXTO.test(normalizar(texto));
}

/** Quantas vezes ele falou: mensagens seguidas contam uma. */
export function rodadasDoCliente(entradas: boolean[]): number {
  return entradas.filter((e, i) => e && !entradas[i - 1]).length;
}

function podeOuvir(s: Pick<SituacaoAudio, "tudoDele" | "orientacao" | "agora">): boolean {
  const hora = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(s.agora),
  );
  return (
    hora >= DAS && hora < ATE && !prefereTexto(s.tudoDele) && !RE_ORIENTACAO_SEM_AUDIO.test(normalizar(s.orientacao ?? ""))
  );
}

// "Como funciona?" sozinho. "Como funciona se o apartamento é financiado?" é outra pergunta.
const RE_COMO_FUNCIONA =
  /\bcomo (e que |que )?(isso |tudo |ai |a credios |esse credito |o credito |o processo )?(funciona(?= ?([?.!,;]|$)| (isso|ai|tudo|aqui|o processo|o credito|esse credito|a credios|a empresa|com voces|com vcs|o trabalho)\b)|voces trabalham|vcs trabalham|e o processo)|\b(me explica|pode explicar) (como|melhor|isso|tudo|o processo)\b|\bquem (sao|e) (voces|vcs|a credios)\b|\bo que (e|faz) a credios\b|\b(e|eh|sao) (um |uma )?(banco|financeira)\b|\b(voces|vcs) (q |que )?(que )?emprestam\b/;
/** Assuntos em que explicar a Credios atropela o que ele trouxe. */
const RE_OUTRO_ASSUNTO = [
  // Susto com o preço ou com a soma.
  /\bcar[oa]s?\b|\bcarissim|\bsalgad|\babus|\babsurd|\bassust|\bpesad|\bpuxad|\b(o )?(dobro|triplo)\b|\bexorbitant|\bparcelas? alta|\bjuros? (muito |tao )?alt|\bpagar (quase|mais de)\b|\btudo isso\b/,
  // Desconfiança. (O CNPJ só conta quando ele pede o nosso: "vai pelo CNPJ" é do pedido dele.)
  /\bconfi(o|ar|avel|aveis|anca)\b|\bdesconfi|\bgolpe|\bfraude|\breclame aqui\b|\b(qual|passa|manda|me da|informa) (e |eh )?(o |seu |o seu |me o )?cnpj\b|\b(seu|teu) cnpj\b|\bcnpj (de |da |dos )?(voces|vcs|vc|credios)\b|\b(voces|vcs|vc) (tem|possuem) cnpj\b|\b(e|eh|sao) (seri[ao]s?|segur[ao]s?|verdade)\b/,
  // Está com uma proposta na mão ou comparando números.
  /\bpropostas?\b|\d\s*%|\btaxa d[eo]s?\b|\bofereceram\b|\bme (passaram|passou)\b/,
  // Está se despedindo, ocupado, sem tempo ou adiando.
  /\bdirigindo\b|\bno (transito|volante)\b|\b(to|tou|estou|ainda) na (estrada|rua|rodovia)\b|\bem reuniao\b|\b(no|a caminho do) (trabalho|servico) agora\b|\b(de|a|anoite|noite|amanha|semana|depois) (eu )?(vejo|mando|falo|te chamo|envio)\b|\b(vejo|mando|falo|envio|te chamo) (isso |tudo |os documentos )?(de noite|a noite|anoite|amanha|depois|mais tarde|semana que vem)\b/,
  /\bvou (pensar|ver|conversar|falar com)\b|\bdepois (eu )?(vejo|falo|te)\b|\bagora nao\b|\bsem tempo\b|\bcorrid[oa]\b|\btchau\b|\bate (mais|logo|amanha)\b|\bnao (quero|tenho) (mais )?(interesse)?\b/,
];

/** Já quer mandar os documentos: o áudio só cabe na passagem, junto com o link. */
const RE_DOCUMENTOS = /\bdocument|\bpapelada\b|\blink\b|\bmatricula\b|\bo ?q(ue)? (eu |e que eu )?(mando|envio|preciso)\b/;
/** Está no meio de uma conta: a resposta é o número, e o áudio mudaria de assunto. */
const RE_CONTA = /\bparcelas?\b|\bjuros?\b|\btaxas?\b|\bipca\b|\binflacao\b|\bquitar\b|\bamortiz|\b\d+ ?(x|vezes|meses|anos|mil)\b|\b(quanto|qto|qnto) (fica|sai|da|sobra|pago|paga)\b/;

/** Ele perguntou alguma coisa? Muita gente não usa ponto de interrogação. */
const RE_PERGUNTA =
  /\?|(^|[\n,.] ?)(e |mas |entao |so )?(qual|quais|quanto|quantos|qto|qnto|quando|qdo|como|onde|quem|por ?que|pq|o que|oq|posso|da (pra|para)|precisa|tem como|sera que|vcs|voces)\b/;

/** O áudio cabe nesta resposta? */
export function decidirAudio(s: SituacaoAudio): DecisaoAudio {
  if (s.jaMandou || s.momento !== "conhecendo" || !podeOuvir(s)) return "nao";
  const t = normalizar(s.doCliente);
  if (RE_OUTRO_ASSUNTO.some((re) => re.test(t)) || querConferirContato(s.doCliente)) return "nao";
  // O áudio fala em vistoria: contradiz quem acabou de ler que em apartamento não vai ninguém.
  if (s.nossas.some((n) => RE_AVALIA_A_DISTANCIA.test(normalizar(n)))) return "nao";
  // Já leu a mesma explicação: o áudio só repetiria.
  const jaSabe = pontosJaDitos(s.nossas);
  if ((["parceiros", "sem_compromisso", "caminho"] as const).every((p) => jaSabe.has(p))) return "nao";
  if (s.passagem) return "vai";
  if (RE_DOCUMENTOS.test(t)) return "nao";
  if (RE_COMO_FUNCIONA.test(t)) return "vai";
  if (s.rodadas < s.aPartirDe || RE_CONTA.test(t)) return "nao";
  return RE_PERGUNTA.test(t) ? "pode" : "vai";
}

const RE_AVALIA_A_DISTANCIA =
  /\baval[^.!?]{0,40}\b(a distancia|remot[ao])\b|\b(ninguem|nao vai ninguem|nao precisa ir ninguem)\b[^.!?]{0,25}\b(ir|vai|ai|visitar)\b/;

/** O bloco do contexto sobre o áudio. Vazio quando ele não entra nesta resposta. */
export function blocoAudio(decisao: DecisaoAudio): string {
  if (decisao === "nao") return "";
  const conta = `um áudio pronto de ${AUDIO.segundos} segundos, com a voz do Gabriel, da Credios, que conta o seguinte: ${AUDIO.resumo}`;
  return decisao === "vai"
    ? `# Áudio nesta resposta
- Logo depois da sua mensagem, o sistema manda ${conta}. Escreva só a sua reação ao que ele acabou de dizer, em uma ou duas frases, sem explicar nada disso e sem falar do áudio. Se couber uma pergunta, ela sai depois do áudio. Se ele só pediu para explicar como funciona, deixe a resposta vazia: o áudio é a resposta. Se perguntou outra coisa junto, responda essa parte.`
    : `# Áudio disponível
- O sistema tem ${conta}. É a melhor forma de ele conhecer a Credios, e sai uma vez só na conversa. Marque audio = true: a sua resposta ao que ele perguntou sai primeiro, em poucas linhas, e o áudio logo depois. Não escreva o que o áudio conta nem fale dele. Marque false se ele estiver aflito ou irritado, ou se a pergunta dele pede uma explicação longa: o áudio fica para a próxima.`;
}

const RE_FALA_DO_AUDIO =
  /\b(mando|mandar|manda|segue|seguir|envio|enviar|gravei|gravar|explico|explica|conta|conto|ouv[ea]|ouvir|escut[ae]|escutar)\b[^.!?]{0,40}\baudio\b|\baudio\b[^.!?]{0,40}\b(explic|cont|abaixo|embaixo|a seguir|que vem)/;

/** Quem escreve não anuncia o áudio: ele aparece sozinho. */
export function semAnuncioDoAudio(texto: string): string {
  return texto
    .split(/\n{2,}/)
    .map((p) =>
      p
        .split(/(?<=[.!?…👇])\s+/u)
        .filter((f) => !RE_FALA_DO_AUDIO.test(normalizar(f)))
        .join(" ")
        .trim(),
    )
    .filter((p) => /\p{L}/u.test(p))
    .join("\n\n");
}

/** `anuncio`: a frase que apresenta o áudio, quando ela sai em mensagem própria. */
export type PartesComAudio = { antes: string; anuncio?: string; depois: string };

/** Com link e lista, só o último parágrafo pode ser a pergunta. */
function perguntaNoFim(texto: string): { corpo: string; pergunta: string } {
  const paragrafos = texto.trim().split(/\n{2,}/);
  const ultimo = paragrafos.at(-1)!.trim();
  return paragrafos.length > 1 && ultimo.endsWith("?") && !/\/portal\/|\n/.test(ultimo)
    ? { corpo: paragrafos.slice(0, -1).join("\n\n"), pergunta: ultimo }
    : { corpo: texto, pergunta: "" };
}

/**
 * A ordem em que tudo sai: o texto, o áudio e, por último, a pergunta (a última
 * coisa que ele vê é o que tem de responder). O link e a lista não esperam o áudio.
 */
export function partesComAudio(texto: string, p: { apresentar: boolean; comLink?: boolean }): PartesComAudio {
  if (p.comLink) {
    const { corpo, pergunta } = perguntaNoFim(texto);
    return { antes: corpo.trim(), ...(p.apresentar ? { anuncio: APRESENTACAO_COM_LINK } : {}), depois: pergunta };
  }
  const { corpo, pergunta } = separarPergunta(texto);
  return {
    antes: [corpo.trim(), p.apresentar ? APRESENTACAO : ""].filter(Boolean).join("\n\n"),
    depois: pergunta,
  };
}

/** Como o áudio aparece na conversa que a IA lê. */
export function audioParaIA(conteudo: string): string {
  return `[Áudio enviado: "${conteudo.replace(/^🎤\s*/u, "").trim()}"]`;
}
