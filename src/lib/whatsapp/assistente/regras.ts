import { createHash } from "node:crypto";

import { CNPJ_CREDIOS } from "@/lib/whatsapp/base-credios";
import { prometeContato, semNegarContato } from "@/lib/whatsapp/guardas";
import { linkDuvidoso, semLinks } from "@/lib/whatsapp/links";

// Regras puras do assistente que responde pelo número do consultor, só nas
// conversas que ele liga (owner, 28/12/2026). Testadas em
// tests/assistente-numero.test.ts.

/** O `kind` do evento na ficha do lead: o mais recente da conversa é o que vale. */
export const KIND_ASSISTENTE = "assistente_numero";

export type AcaoAssistente = "ligado" | "desligado" | "pausado";

export const MOTIVOS_DA_IA = [
  "pergunta_robo",
  "pediu_ligacao",
  "condicao_especial",
  "fora_da_base",
  "reclamacao",
  "desistiu",
] as const;
export type MotivoDaIA = (typeof MOTIVOS_DA_IA)[number];

export type MotivoPausa =
  | MotivoDaIA
  | "voce_respondeu"
  | "pediu_parada"
  | "documentos_completos"
  | "texto_recusado"
  | "sem_resposta"
  | "envio_falhou"
  | "muitas_mensagens"
  | "lead_encerrado";

/** Como a pausa aparece na conversa, na ficha e no e-mail. */
export const ROTULO_PAUSA: Record<MotivoPausa, string> = {
  pergunta_robo: "o cliente perguntou se fala com um robô",
  pediu_ligacao: "o cliente quer falar por ligação ou marcar um horário",
  condicao_especial: "o cliente pediu uma condição especial",
  fora_da_base: "o cliente perguntou algo que só você responde",
  reclamacao: "o cliente reclamou do atendimento",
  desistiu: "o cliente disse que não quer seguir agora",
  voce_respondeu: "você escreveu na conversa",
  pediu_parada: "o cliente pediu para não receber mais mensagens",
  documentos_completos: "a documentação ficou completa",
  texto_recusado: "a resposta não passou na conferência",
  sem_resposta: "a resposta não saiu a tempo",
  envio_falhou: "o WhatsApp recusou a mensagem",
  muitas_mensagens: "a conversa ficou longa demais para seguir sozinha",
  lead_encerrado: "o lead está encerrado no CRM",
};

/** O consultor fica sabendo, e a conversa segue (kind do evento na ficha). */
export const KIND_PERGUNTA_ABERTA = "assistente_pergunta_aberta";

/** Paradas em que o cliente ainda ouve uma frase antes de o consultor assumir. */
export const DESPEDE: readonly MotivoDaIA[] = ["pediu_ligacao", "condicao_especial", "desistiu"];

/** Pausas que não viram e-mail: foi ele mesmo, ou outro aviso já sai. */
export const SEM_EMAIL: readonly MotivoPausa[] = ["voce_respondeu", "documentos_completos"];

/** Espera para juntar mensagens seguidas do cliente (e não responder no mesmo segundo). */
export const ESPERA_RESPOSTA_MS = 20_000;
/** O cron assume a mensagem que ficou sem resposta depois disto. */
export const RETOMA_DEPOIS_MS = 3 * 60_000;
/** E desiste (pausa e avisa) depois disto. */
export const DESISTE_DEPOIS_MS = 30 * 60_000;
export const MAX_MENSAGENS_24H = 40;

/** Minúsculas, sem acento e sem espaço nas pontas. */
export function normalizar(texto: string): string {
  return texto.trim().toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

/**
 * O cliente quer saber se fala com uma máquina? Vale antes de qualquer chamada
 * à IA: a conversa volta para o consultor sem resposta nenhuma.
 */
export function perguntaSeEhRobo(texto: string, nomeDoConsultor = ""): boolean {
  const t = normalizar(texto).replace(/\s+/g, " ");
  const nome = normalizar(nomeDoConsultor).match(/^[a-z]+/)?.[0];
  const robo =
    "(robo|robot|bot|chatbot|chat ?gpt|inteligencia artificial|atendente virtual|assistente virtual|(mensagem|resposta|atendimento) (automatic[ao]|eletronic[ao]))";
  // "ia" em minúsculas é quase sempre o verbo ("eu ia perguntar").
  if (/\bI\.?A\b/.test(texto) || /\b(uma|com|por) ia\s*[?!.]?$/.test(t)) return true;
  const voce = "(voce|vc)";
  if (
    // "é gente ou máquina?", "pessoa ou robô?"
    /\b(gente|pessoa|humano|homem)\b[^.!?]{0,12}\bou\b[^.!?]{0,15}\b(maquina|robo|robot|bot|ia|computador|sistema)\b/.test(t) ||
    // "isso aqui é automático?" (débito automático é outra coisa)
    /\b(isso|isto|aqui|conversa|respostas?|mensage(m|ns)|atendimento)\b(?![^.!?]*\bdebito)[^.!?]{0,25}\bautomatic[ao]s?\b[^.!]{0,15}\?/.test(t) ||
    // "Gabriel, é você?", "é você, Gabriel?", "é você?"
    (nome && new RegExp(`\\b${nome}\\b[\\s,]+(e|eh) ${voce}\\b[^.!]{0,8}\\?`).test(t)) ||
    (nome && new RegExp(`\\b(e|eh) ${voce}[\\s,]+(o )?${nome}\\s*\\?`).test(t)) ||
    new RegExp(`(^|[.!?,] ?)(e|eh) ${voce}( ai| mesmo)?\\s*\\?`).test(t)
  ) {
    return true;
  }
  return (
    new RegExp(`\\b(e|eh|sou|seria|falando com|falo com|parece|usam?|usando|voce|vc)( mesmo)?( um| uma| o| a)? ${robo}\\b`).test(t) ||
    new RegExp(`\\b${robo}\\b[^.!]{0,25}\\?`).test(t) ||
    /\b(falando com|falo com|voce e|vc e|vc eh|isso e) (um |uma )?maquina\b/.test(t) ||
    // "esse áudio é gravado?", "essa voz é de verdade?"
    /\b(audio|voz)\b[^.!?]{0,30}\b(gravad[oa]|robo|robot|ia|inteligencia artificial|artificial|sintetic[oa]|clonad[oa]|gerad[oa]|computador|maquina|automatic[oa]|de verdade|real|sua mesmo|voce mesmo|vc mesmo)\b[^.!]{0,20}\?/.test(t) ||
    /\b(voce|vc|isso|ai|quem fala|falando|falo)\b[^.!?]{0,30}\b(humano|pessoa (de verdade|real|mesmo)|gente de verdade)\b[^.!]{0,20}\?/.test(t) ||
    new RegExp(`\\b(e|eh) (voce|vc${nome ? `|(o )?${nome}` : ""}) mesmo\\s*\\?`).test(t) ||
    /\b(e|eh) (uma pessoa|humano)\b[^.!]{0,20}\?/.test(t)
  );
}

/** A resposta pode sair em até três mensagens: o texto, o áudio e a pergunta. */
export type ParteDaResposta = "texto" | "link" | "audio" | "depois";
const PARTES: readonly ParteDaResposta[] = ["texto", "link", "audio", "depois"];

/** Mesmo pedido, mesmo id: a mensagem nunca sai duas vezes (índice único no banco). */
export function idDaResposta(mensagemDoClienteId: string, parte: ParteDaResposta = "texto"): string {
  const h = createHash("sha256")
    .update(`${KIND_ASSISTENTE}:${mensagemDoClienteId}${parte === "texto" ? "" : `:${parte}`}`)
    .digest("hex");
  // Formato de UUID v8 (livre): a coluna client_id é uuid.
  const variante = ((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variante}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * O que o cliente escreveu e ninguém respondeu, na ordem. Vazio = nada a
 * responder. A resposta do assistente cobre até a mensagem que ela respondeu (o
 * id do envio vem dela), não o que chegou enquanto ela saía.
 */
export function semResposta<M extends { id: string; entrada: boolean; clientId: string | null; naoSaiu: boolean }>(
  msgs: M[],
): M[] {
  const posicao = new Map(
    msgs.flatMap((m, i) => (m.entrada ? PARTES.map((parte) => [idDaResposta(m.id, parte), i] as const) : [])),
  );
  let ate = -1;
  msgs.forEach((m, i) => {
    if (!m.entrada && !m.naoSaiu) ate = Math.max(ate, (m.clientId ? posicao.get(m.clientId) : undefined) ?? i);
  });
  return msgs.slice(ate + 1).filter((m) => m.entrada);
}

/** Uma parte da resposta a esta mensagem foi tentada e não chegou? */
/**
 * O dono escreveu depois de ligar e antes de qualquer resposta (do cliente ou
 * do assistente): é a mensagem que abre a conversa, e o assistente continua.
 */
export function abrindoConversa(
  msgs: { em: Date; entrada: boolean; doAssistente: boolean }[],
  ligadoEm: Date,
): boolean {
  const antes = msgs.filter((m) => m.em < ligadoEm).at(-1);
  if (antes && (antes.entrada || antes.doAssistente)) return false;
  return !msgs.some((m) => m.em >= ligadoEm && (m.entrada || m.doAssistente));
}

export function respostaNaoSaiu(
  msgs: { clientId: string | null; naoSaiu: boolean }[],
  mensagemDoClienteId: string,
): boolean {
  const ids = new Set(PARTES.map((parte) => idDaResposta(mensagemDoClienteId, parte)));
  return msgs.some((m) => m.naoSaiu && !!m.clientId && ids.has(m.clientId));
}

/** "R$ 250 mil", "3.136,50", "1,5 milhão", "700k", "2500 reais" → reais. */
export function valoresEmReais(texto: string): number[] {
  const saida: number[] = [];
  const re = /(r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)(\s*(mil|milh[aã]o|milh[oõ]es|mi|k)\b)?(\s*reais\b)?/giu;
  for (const m of texto.matchAll(re)) {
    const escala = normalizar(m[4] ?? "");
    // Número solto (prazo, quantidade, data) não é valor.
    if (!m[1] && !escala && !m[5] && !m[2]!.includes(".")) continue;
    const n = Number(m[2]!.replace(/\./g, "").replace(",", "."));
    saida.push(n * (escala === "mil" || escala === "k" ? 1_000 : escala ? 1_000_000 : 1));
  }
  return saida;
}

export function percentuais(texto: string): number[] {
  return [...texto.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:%|por\s+cento)/gi)].map((m) => Number(m[1]!.replace(",", ".")));
}

/** Os números que podem aparecer na resposta. */
export type NumerosPermitidos = {
  reais: number[];
  percentuais: number[];
  /** Taxas que o cliente contou de outro lugar: só saem ditas como sendo de lá. */
  percentuaisDeFora?: number[];
  /** O que já escrevemos nesta conversa e a orientação: os links que estão ali são nossos. */
  nossos?: string[];
};

const perto = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, b * 0.02);

// O link e a lista saem na mesma mensagem: "vou te mandar o link" não é promessa.
const RE_PROMETE_ENVIO =
  /\b((vou|irei|posso|consigo) (te |lhe |ja )*(enviar|mandar|encaminhar|repassar)|(te|lhe) (mando|envio|encaminho|repasso))\b(?![^.!?]{0,20}\b(link|lista)\b)/;
const RE_PROMESSA =
  /\b(vou|irei) (te |lhe |ja )*(analisar|simular|cadastrar|providenciar|pedir|resolver|ver)\b|\bvolto (aqui|com|a falar|logo|ja)\b|\b(confiro|verifico|analiso|consulto) (isso|aqui|e|com|para)\b|\b(te|lhe|ja te) (ligo|retorno|chamo|aviso|respondo|confirmo|falo|passo)\b|\b(vou|irei|posso|consigo) (te |lhe )?(ligar|retornar|verificar|conferir|checar|consultar|avisar|confirmar com|falar com|ver com|negociar)\b|\b(ja|logo|em breve) (te )?retorno\b|\bassim que (eu )?(tiver|souber|conseguir)\b/;
const RE_APROVADO =
  /\b(aprovou|aprovaram|aprovamos|liberou|liberaram|libero|liberamos|(esta|estao|foi|ja) liberad[oa]s?|(consigo|vou) liberar|(passa|passou|se enquadra|enquadra) na politica|(perfil|renda|imovel|caso|pedido) (ja )?((passa|passou)(?! (por|pel|a |para|pra|de |d[oa] ))|foi aceito|esta aceito)|pre ?-?aprovad[oa]s?|(esta|foi|ja|sera|vai ser|fica|ficou) (pre-? ?)?aprovad[oa]|aprovacao (garantida|certa)|credito (garantido|certo))\b/;
/** "Quando for aprovado", "se a proposta já aprovada", "não está aprovado": explica o caminho, não promete. */
const RE_HIPOTESE = /\b(se|quando|caso|depois|apos|assim que|so|somente|ate|antes|nao|nunca|sem)\b/;
const RE_COMECA_HIPOTESE = /^\W*(e |mas |ai )?(se|quando|caso|depois|apos|assim que|so)\b/;
const deuPorAprovado = (t: string) =>
  t.split(/(?<=[.!?:;])\s+|\n+/).some((frase) => {
    const m = RE_APROVADO.exec(frase);
    if (!m) return false;
    // Vale a condição da mesma oração, ou a que abre a frase.
    const oracao = frase.slice(0, m.index).split(",").pop()!;
    return !RE_HIPOTESE.test(oracao) && !RE_COMECA_HIPOTESE.test(frase);
  });
const RE_DE_OUTRO_LUGAR =
  /\b(dele|deles|dela|delas|ele|eles|gerente|la|bradesco|itau|santander|caixa|inter|c6|creditas|cashme|outr[ao] (banco|financeira|proposta)|te (passou|passaram|falou|falaram|disse|disseram|ofereceu|ofereceram))\b/;
const RE_SOU_HUMANO =
  /\b(nao sou (um |uma )?(robo|bot|ia|maquina|assistente)|sou (humano|(uma )?pessoa|gente)|sou eu\b|eu mesmo|(aqui e|aqui sou|sou) (eu|o [a-z]+) mesmo|nao (e|eh) (um )?(robo|bot|automatico))\b/;

/**
 * O que ele pode dizer que vai fazer: "confirmar" quando a pergunta foi para o
 * consultor (que recebe o e-mail); "seguir" quando os documentos ficaram
 * completos e o passo seguinte é mesmo conferir e levar às instituições.
 */
export type Promessa = "nenhuma" | "confirmar" | "seguir";

const PODE_CONFIRMAR = [
  /\b(vou|irei|posso|consigo) (te |lhe |ja |so )*(ver|verificar|conferir|checar|consultar|confirmar)\b/g,
  /\b(confiro|verifico|consulto) (isso|aqui|e|com|para)\b/g,
  /\b(te|lhe|ja te) (aviso|respondo|confirmo|falo|retorno|passo)\b/g,
  /\bvolto (aqui|com|a falar|logo|ja)\b/g,
  /\bassim que (eu )?(tiver|souber|conseguir)\b/g,
  /\b(vou|irei|posso) (te |lhe )?(avisar|confirmar com|ver com|verificar|conferir|checar|consultar)\b/g,
];
const PODE_SEGUIR = [/\b(vou|irei) (ja )?(enviar|mandar|encaminhar|analisar)\b/g, /\b(confiro|analiso) (tudo|os|a|cada)\b/g];

function prometeu(t: string, pode: Promessa): boolean {
  const livres = pode === "nenhuma" ? [] : pode === "confirmar" ? PODE_CONFIRMAR : [...PODE_CONFIRMAR, ...PODE_SEGUIR];
  const resto = livres.reduce((x, re) => x.replace(re, " "), semNegarContato(t));
  return RE_PROMESSA.test(resto) || RE_PROMETE_ENVIO.test(resto);
}

/**
 * Confere o que a IA escreveu antes de sair no nome do consultor. Devolve o
 * problema em uma frase (vira correção para a segunda tentativa) ou null.
 */
export function problemaNoTexto(texto: string, permitidos: NumerosPermitidos, pode: Promessa = "nenhuma"): string | null {
  const t = normalizar(texto);
  const duvidoso = linkDuvidoso(texto, permitidos.nossos);
  if (duvidoso) {
    return `Você escreveu o endereço ${duvidoso}, que não está entre os confiáveis. Use só os endereços deste texto ou da orientação do consultor, ou reescreva sem ele. O link dos documentos vai pelo campo documentos.`;
  }
  // Link confiável e CNPJ não são telefone nem valor em reais.
  const semEndereco = semLinks(texto).replaceAll(CNPJ_CREDIOS, "");
  if (/\S@\S/.test(semEndereco)) return "Você escreveu um e-mail. Reescreva sem ele.";
  if (/(\(?\b\d{2}\)?[\s.-]?)9?\d{4}[\s.-]?\d{4}\b|\b0800\b/.test(semEndereco)) {
    return "Você escreveu um telefone. Reescreva sem ele.";
  }
  if (RE_SOU_HUMANO.test(t)) {
    return "Você afirmou ser uma pessoa ou negou ser um robô. Nunca faça isso: preencha parar com pergunta_robo.";
  }
  if (deuPorAprovado(t)) return "Você deu o crédito como aprovado ou garantido. Reescreva sem isso.";
  if (prometeu(t, pode) || prometeContato(texto)) {
    return pode === "nenhuma"
      ? "Você prometeu fazer algo depois (ligar, conferir, enviar, retornar, avisar). Se é uma pergunta que só o consultor responde, preencha em_aberto com ela e diga que confirma e fala com ele aqui. Se não é, reescreva sem a promessa."
      : "Você prometeu mais do que pode. Reescreva dizendo só que confirma esse ponto e fala com ele por aqui, sem ligar, enviar, simular, negociar nem dizer quando.";
  }
  const estranho = valoresEmReais(semEndereco).find((v) => !permitidos.reais.some((p) => perto(v, p)));
  if (estranho != null) {
    return `Você citou R$ ${estranho.toLocaleString("pt-BR")}, que não está no contexto. Use só os valores do contexto ou peça o cálculo em simular_credito_reais.`;
  }
  const igual = (v: number) => (p: number) => Math.abs(p - v) < 0.006;
  const taxa = semEndereco
    .split(/(?<=[.!?])\s+|\n+/)
    .flatMap((frase) => {
      const deLa = RE_DE_OUTRO_LUGAR.test(normalizar(frase)) ? (permitidos.percentuaisDeFora ?? []) : [];
      return percentuais(frase).filter((v) => ![...permitidos.percentuais, ...deLa].some(igual(v)));
    })
    .at(0);
  if (taxa != null) {
    return `Você citou ${String(taxa).replace(".", ",")}%, que não está no contexto. Use só os percentuais do contexto.`;
  }
  return null;
}

/** Travessão vira vírgula e negrito some: ninguém escreve assim no WhatsApp. */
export function limparEscrita(texto: string): string {
  return texto
    .replace(/\s+[—–]\s+/g, ", ")
    .replace(/—/g, ", ")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** O cliente quer seguir ou perguntou dos documentos? Aí o link não espera a conversa toda. */
export function querMandarDocumentos(texto: string): boolean {
  const t = normalizar(texto);
  return (
    /\b(documento|documentos|documentacao|papelada|link)\b/.test(t) ||
    /\b(o que|oq|oque|quais|q) (e que )?(voce|vc|voces|vcs|eu)? ?(precisa|precisam|preciso|falta|tenho que|mando|envio|mandar|enviar|separo)\b/.test(t) ||
    /\b(quero|podemos|pode|vamos|bora|queria|gostaria de) (ja )?(seguir|continuar|comecar|avancar|dar (inicio|entrada|sequencia)|em frente|prosseguir)\b(?! \w+ndo\b)/.test(t) ||
    /\b(vamos|bora) (la|nessa|fazer)\b/.test(t) ||
    /^(bora|vamos|partiu)\W*$/.test(t)
  );
}

/** Oferecemos o link na última mensagem e ele disse sim. */
export function aceitouOLink(nossaUltima: string | null | undefined, texto: string): boolean {
  return (
    /\b(link|documentos)\b[^?]*\?\s*$/.test(normalizar(nossaUltima ?? "")) &&
    /^(sim|pode|claro|ok|quero|manda|bora|vamos|isso|certo|beleza|blz|por favor|com certeza)\b/.test(normalizar(texto).trim())
  );
}
