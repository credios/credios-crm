import { pontosJaDitos } from "@/lib/whatsapp/base-credios";
import { separarPergunta } from "@/lib/documentos/essenciais";
import { querConferirContato } from "@/lib/whatsapp/guardas";
import { soAchouCaro, type Momento } from "@/lib/whatsapp/momento";

import { APRESENTACAO, AUDIO_IDS, AUDIOS, ehAudioId, type AudioId, type VersaoAudio } from "./roteiros";

// Quando cada áudio pode sair, e o que vai escrito junto. Puro, testado em
// tests/audios-voz.test.ts. A IA escolhe entre os que o código libera; o "como
// funciona" sai em toda conversa que se desenvolve (owner, 28/12/2026).

/** Por cliente, fora o "chegou tudo". Mais que isto vira propaganda. */
export const MAX_AUDIOS = 3;
/** Horário de Brasília em que uma mensagem de voz não incomoda. */
const DAS = 7;
const ATE = 22;
/** Endereço que o áudio "Medo de golpe" promete mandar por escrito. */
const URL_CONFERIR = "https://credios.com.br/e-a-credios";

export type SituacaoAudio = {
  momento: Momento;
  /** Os que este cliente já recebeu, por qualquer número nosso. */
  enviados: readonly AudioId[];
  /** Vezes que ele falou nesta conversa, contando a de agora. */
  rodadas: number;
  /** O que ele escreveu e está sem resposta. */
  doCliente: string;
  /** Tudo o que ele já escreveu nesta conversa. */
  tudoDele: string;
  /** O que já escrevemos (e falamos) para ele. */
  nossas: string[];
  /** A nossa última mensagem foi um áudio? */
  acabouDeOuvir: boolean;
  /** Orientação do consultor para a conversa, quando houver. */
  orientacao?: string;
  agora: Date;
};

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

const RE_COMO_FUNCIONA =
  /\bcomo (e que |que )?(isso |tudo |ai |a credios |esse credito |o credito |o processo )?(funciona|voces trabalham|vcs trabalham|e o processo)\b|\bme explica|\bpode explicar|\bquem (sao|e) (voces|vcs|a credios)\b|\bo que (e|faz) a credios\b/;
const RE_CUSTO_OU_COMPARA =
  /\b(cobra\w*|custa|custos?|taxa de (servico|assessoria)|comissao|gratis|gratuito|de graca|paga\w* (alg[ou]|voces|vcs|para voces)|ganha\w* (dinheiro|com isso|quanto)|bradesco|itau|santander|caixa|inter|c6|creditas|cashme|bari|daycoval|outr[oa]s? (banco|financeira|empresa|proposta|lugar)|meu banco|gerente|compar\w+|pesquisand\w+|pensar|vou ver|sem compromisso|contrato com voces|por ?que (a credios|voces|vcs))\b/;
const RE_RECLAMA_DO_PRECO =
  /\bcaros?\b|\bcarissim|\b(muito|mais|ta|esta|e|eh|bem|meio|achei|tao|ficou|sai|saindo) caras?\b|\bsalgad|\babusiv|\babsurd|\bexorbitant|\bpuxad|\bpesad|\bassust|\b(o )?(dobro|triplo)\b|\bmuitos? juros?\b|\bjuros?\b[^.!?]{0,20}\balt[oa]s?\b|\btaxas?\b[^.!?]{0,20}\balt[ao]s?\b|\balt[oa]s? demais\b|\bpagar (quase|mais de)\b|\btudo isso\b/;
const RE_FALA_DE_DOCUMENTO =
  /\b(document\w*|papelada|matricula|iptu|imposto de renda|irp?f?|extratos?|holerites?|contracheques?|cnh|rg|comprovantes?|meus dados)\b/;
const RE_RECEIO_OU_TRABALHO =
  /\bpor ?que\b|\bp(a)?ra que\b|\bnecessari|\bprecisa (disso|de tud|mesmo|tud)|\bmedo\b|\breceio\b|\bsegur[oa]\b|\bnao (quero|gosto|me sinto|vou|sei se|acho)\b|\bdificil|\bcomplicad|\btrabalh(o|oso|eira)\b|\bmuit[oa]s? (coisa|document|papel)|\btant[oa]s?\b|\bburocra|\bdemora|\bquem (ve|vai ver|tem acesso)\b|\bsigil/;
const RE_DESCONFIA =
  /\bconfi(o|ar|avel|aveis|anca)\b|\bdesconfi|\b(empresa|voces|vcs|isso) (e |sao |eh )?(seri[ao]s?|real|reais|de verdade|existe\w*)\b|\be (seguro|confiavel|verdade|serio)\b|\breclame aqui\b|\bcnpj\b/;

/** Os que cabem agora, na ordem da biblioteca. A IA escolhe um, ou nenhum. */
export function audiosDisponiveis(s: SituacaoAudio): AudioId[] {
  if (!podeOuvir(s) || s.acabouDeOuvir) return [];
  if (s.enviados.filter((a) => a !== "proximos_passos").length >= MAX_AUDIOS) return [];
  const t = normalizar(s.doCliente);
  const conhecendo = s.momento === "conhecendo";
  const cabe: Record<AudioId, boolean> = {
    como_funciona: conhecendo && (s.rodadas >= 2 || RE_COMO_FUNCIONA.test(t)),
    por_que_credios: conhecendo && (s.rodadas >= 3 || RE_CUSTO_OU_COMPARA.test(t)),
    juros: s.momento !== "analise" && RE_RECLAMA_DO_PRECO.test(t) && soAchouCaro(s.doCliente),
    documentos: s.momento !== "analise" && RE_FALA_DE_DOCUMENTO.test(t) && RE_RECEIO_OU_TRABALHO.test(t),
    confianca: querConferirContato(s.doCliente) || RE_DESCONFIA.test(t),
    proximos_passos: false,
  };
  return AUDIO_IDS.filter((a) => cabe[a] && !s.enviados.includes(a));
}

/**
 * O "como funciona" vai em toda conversa que se desenvolve: passada a hora de a
 * IA escolher o momento, o código cobra. Fica para depois se ele está
 * reclamando do preço ou desconfiado (tem áudio próprio), ou já ouviu tudo.
 */
export function audioACobrar(s: SituacaoAudio, disponiveis: readonly AudioId[], aPartirDe: number): AudioId | null {
  if (s.rodadas < aPartirDe || !disponiveis.includes("como_funciona")) return null;
  if (disponiveis.includes("juros") || disponiveis.includes("confianca")) return null;
  const jaSabe = pontosJaDitos(s.nossas);
  return (["parceiros", "sem_compromisso", "caminho"] as const).every((p) => jaSabe.has(p)) ? null : "como_funciona";
}

/** A documentação ficou completa: cabe o "Chegou tudo, e agora?"? */
export function cabeProximosPassos(s: Pick<SituacaoAudio, "tudoDele" | "orientacao" | "agora" | "enviados">): boolean {
  return podeOuvir(s) && !s.enviados.includes("proximos_passos");
}

/** O bloco do contexto que diz à IA quais áudios ela pode escolher agora. */
export function blocoAudios(disponiveis: readonly AudioId[], versao: VersaoAudio): string {
  return [
    "# Áudios disponíveis agora",
    ...(disponiveis.length
      ? disponiveis.map(
          (a) =>
            `- ${a} (${AUDIOS[a].segundos[versao]} segundos). Conta: ${AUDIOS[a].resumo}. Use quando: ${AUDIOS[a].quando}. ${
              AUDIOS[a].jaPergunta ? "Ele já termina pedindo uma resposta: não escreva pergunta." : "Cabe uma pergunta sua no fim da resposta: ela sai depois do áudio."
            }`,
        )
      : ['- nenhum: responda em texto, com audio = "nao".']),
  ].join("\n");
}

/** Como usar os áudios. Vale para o assistente do número e para a Heloísa do atendimento por IA. */
export const REGRAS_DOS_AUDIOS = `- Alguns assuntos têm um áudio pronto, com a voz do Gabriel, da Credios. O contexto lista os que cabem agora em "Áudios disponíveis agora", com o que cada um conta e quando usar. Um áudio passa mais confiança do que um texto longo: se um deles responde ao que o cliente disse, escolha o áudio em vez de escrever a explicação.
- Para escolher, preencha audio com o nome dele. O sistema manda o áudio logo depois da sua resposta. Só um por vez, e só os da lista.
- Com áudio, a resposta fica curta: até duas frases sobre o que ele disse e o áudio não responde, e, se couber, uma pergunta no fim. Não conte o que o áudio já conta, nem com outras palavras, e não escreva que vai mandar um áudio.
- O que está em um áudio já enviado o cliente já ouviu: não repita. Na conversa ele aparece como "[Áudio enviado: ...]". Nunca escreva isso na resposta.
- Ele disse que não pode ouvir ou prefere ler: conte em texto, em até quatro frases curtas, o que importa do áudio.`;

/** O texto que acompanha um áudio repete ou anuncia o que ele diz? Devolve a correção. */
export function problemaComAudio(resposta: string, audio: AudioId, versao: VersaoAudio): string | null {
  const { corpo } = separarPergunta(resposta);
  const t = normalizar(corpo);
  if (/\baudios?\b/.test(normalizar(resposta))) {
    return `Não fale do áudio na resposta: o sistema manda. Reescreva sem isso e mantenha audio = "${audio}".`;
  }
  const noAudio = pontosJaDitos([AUDIOS[audio].texto[versao]]);
  if ([...pontosJaDitos([corpo])].some((p) => noAudio.has(p)) || t.length > 320) {
    return `O áudio ${audio} já conta isso, e o texto ficou longo ou repetido. Mantenha audio = "${audio}" e reescreva a resposta em até duas frases, só com o que ele disse e o áudio não responde${
      AUDIOS[audio].jaPergunta ? ", sem pergunta" : ", e uma pergunta no fim se couber"
    }. Se não sobrar nada, deixe a resposta vazia.`;
  }
  return null;
}

export type PartesComAudio = { antes: string; audio: AudioId; depois: string };

/**
 * A ordem em que tudo sai: o texto, o áudio e, por último, a pergunta (a última
 * coisa que ele vê é o que tem de responder). Com o link dos documentos, o texto
 * vai inteiro antes: o link não espera o áudio.
 */
export function partesComAudio(
  texto: string,
  audio: AudioId,
  p: { versao: VersaoAudio; comLink?: boolean },
): PartesComAudio {
  const a = AUDIOS[audio];
  const { corpo, pergunta } = p.comLink ? { corpo: texto.trim(), pergunta: "" } : separarPergunta(texto);
  const apresenta = p.versao === "heloisa" && audio !== "proximos_passos" ? APRESENTACAO[audio] : "";
  const endereco =
    audio === "confianca" && !normalizar(texto).includes("credios.com.br/e-a-credios")
      ? `O endereço para conferir é este: ${URL_CONFERIR}`
      : "";
  return {
    antes: [corpo.trim(), apresenta].filter(Boolean).join("\n\n"),
    audio,
    depois: endereco || (a.jaPergunta ? "" : pergunta),
  };
}

/** Como o áudio aparece na conversa que a IA lê. */
export function audioParaIA(audio: unknown, conteudo: string): string {
  const texto = ehAudioId(audio) ? conteudo.replace(/^🎤\s*/u, "").trim() : conteudo;
  return `[Áudio enviado: "${texto}"]`;
}
