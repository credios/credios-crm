// Checagens determinísticas sobre o texto da conversa — puras, sem banco,
// testadas em tests/heloisa-guardas.test.ts.

function normalizar(texto: string): string {
  return texto.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

const VERBO_CONFIRMA =
  /\b(confirmad[oa]s?|confirmei|agendad[oa]s?|agendei|marcad[oa]s?|marquei|fechad[oa]|combinad[oa]|reservad[oa]|garantid[oa]|ficou (para|pra)|fica (para|pra)|te espero|nos vemos|esta (agendad|marcad|confirmad)|ta (agendad|marcad|confirmad))/;
const DATA_OU_HORA =
  /(\b\d{1,2}\s?(:|h)\s?\d{0,2}\b|\b\d{1,2}\/\d{1,2}\b|\b(segunda|terca|quarta|quinta|sexta|sabado|domingo|amanha|hoje)\b)/;

/**
 * O texto AFIRMA que a reunião está marcada? Usado nas fases de agendamento e
 * remarcação quando a IA NÃO preencheu `agendar` — se afirma, a reunião só
 * existiria na conversa (o cliente entra no Meet e não há ninguém).
 *
 * A trava antiga exigia "reuni" junto de "confirmad" e deixou passar todos os
 * casos reais: "Confirmado: segunda-feira, 02/11 às 08:30", "Fechado, sexta
 * 21/08 às 08:00", "Ficou confirmado sexta-feira… com o nosso consultor".
 */
export function afirmaAgendamento(texto: string): boolean {
  const t = normalizar(texto);
  return VERBO_CONFIRMA.test(t) && DATA_OU_HORA.test(t);
}

const SO_ACENO = /^(combinado|certo|perfeito|otimo|claro|fechado|confirmado|agendado|marcado|obrigad[oa])(, [a-z]+)?[!.…]*$/;
const VAI_CONFIRMAR = /\b(um (instante|momento|minutinho)|vou (confirmar|agendar|marcar|verificar|reservar)|na agenda)\b/;

/**
 * O que ela respondeu além do horário escolhido. A confirmação quem escreve é o
 * sistema, depois de criar a reunião: as frases sobre ela saem, o resto fica.
 */
export function respostaAlemDoHorario(texto: string): string {
  const resto = texto
    .split(/(?<=[.!?…])\s+/)
    .filter((f) => {
      const t = normalizar(f.trim());
      return t && !SO_ACENO.test(t) && !VAI_CONFIRMAR.test(t) && !afirmaAgendamento(f);
    })
    .join(" ")
    .trim();
  return afirmaAgendamento(resto) ? "" : resto;
}

/** Botão "Agora não" do template de abertura. */
export function ehOptOut(texto: string): boolean {
  return normalizar(texto.trim()) === "agora nao";
}

/**
 * Versão estrita, pra quando o cliente está respondendo o questionário antes da
 * reunião: "quero trocar dívidas caras" ou "tem parcela em atraso" são resposta,
 * não pedido de remarcação — o verbo só conta junto da reunião.
 */
export function querMexerNaReuniaoNoRoteiro(texto: string): boolean {
  const t = normalizar(texto);
  return /(remarc|reagend|desmarc|outro (horario|dia)|outra hora|(mudar|trocar) (a |o |de |da )?(hora|horario|dia|data)|(cancel|adiar|adia |mudar|trocar|atras)[^.?!]{0,30}(reuniao|conversa|chamada|video)|(reuniao|conversa|chamada)[^.?!]{0,30}(cancel|adia|mudar|trocar|atras)|(passar|mudar|deixar|jogar) (pra|para) (a )?(segunda|terca|quarta|quinta|sexta|amanha|outr|semana que)|nao (vou|consigo|posso|poderei) (poder )?(participar|comparecer)|nao vai dar (pra|para) (participar|fazer a reuniao))/.test(
    t,
  );
}

/**
 * O cliente quer mexer na reunião já marcada (remarcar/cancelar)? Heurística
 * por palavras-chave — só pra DECIDIR entrar no fluxo; a Heloísa confirma a
 * intenção.
 */
export function querMexerNaReuniao(texto: string): boolean {
  const t = normalizar(texto);
  return /(remarc|reagend|desmarc|cancel|adiar|atras|trocar|outro (horario|dia)|outra hora|mudar (a |o |de )?(hora|horario|dia|reuni)|nao (vou|consigo|posso|poderei|vai) (dar|ir|participar|comparecer|conseguir)|nao vai dar|preciso (mudar|remarcar|cancelar))/.test(
    t,
  );
}

/**
 * O cliente pediu para NÃO receber mais mensagens. Só mensagem curta e
 * inequívoca: "pare de cobrar juros" ou "não quero mais esse valor" não contam.
 * ("Agora não" é pausa — ver ehOptOut.)
 */
export function ehPedidoDeParada(texto: string): boolean {
  const t = normalizar(texto)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(oi|ola|bom dia|boa tarde|boa noite)\s+/, "")
    .replace(/^(por favor|pfv|pf|favor)\s+/, "")
    .replace(/\s+(por favor|pfv|pf|obrigad[oa]|valeu|grat[oa])$/, "");
  if (!t || t.length > 90) return false;
  if (/^(pare|parar|para|stop|sair|descadastrar|cancelar mensagens|chega)$/.test(t)) return true;
  if (/^(pare|parem|para|parar) (de|com) (me )?(mandar|enviar|mensagem|mensagens|escrever|incomodar|encher|insistir)/.test(t))
    return true;
  const fim = "( mais)?( nenhuma| nada| nenhum tipo de| mensagens| mensagem| aqui| por aqui| no whatsapp| voces)*$";
  const verbo = "(mande|mandem|mandar|envie|enviem|enviar|chame|chamem|escreva|escrevam)";
  if (/\bnao me (incomod|perturb)em?( mais)?$/.test(t)) return true;
  // "não me mande mais", "não me envie mensagem". Sem o "mais", o "nada" ou a
  // "mensagem" não conta: "não precisa me enviar" responde a uma oferta, e
  // "não me ligue" é preferência de canal.
  const basta = "( mais| nada| nenhuma| mensagens| mensagem)";
  if (new RegExp(`\\bnao (precisa(m)? )?me ${verbo}${basta}${fim}`).test(t)) return true;
  if (new RegExp(`\\bnao ${verbo} (me |mais |mensage)[a-z ]*$`).test(t) && new RegExp(`${verbo}( me)?${fim}`).test(t)) return true;
  if (new RegExp(`\\bnao quero (mais )?(receber|que me (mandem|enviem|chamem))${fim}`).test(t)) return true;
  if (/\bnao quero mais (mensagens|mensagem|contato)( de voces)?$/.test(t)) return true;
  return /\b(tir[ae]m?|remov[ae]r?|retir[ae]|excluir|exclua|apagu?[ae])( o)?( meu)? ?(numero|contato|telefone|cadastro|da lista|dessa lista|desta lista)( da lista| de voces| do sistema| dai)*$/.test(
    t,
  );
}

const PALAVRA_CORTESIA =
  /^(ok|okay|okey|blz|beleza|certo|ta|ta bom|ta certo|tudo bem|tudo certo|entendi|entendido|combinado|perfeito|otimo|show|legal|bom|sim|obg|obrigad[oa]|muito obrigad[oa]|valeu|vlw|grat[oa]|agradeco|agradecid[oa]|eu que agradeco|de nada|igualmente|bom dia|boa tarde|boa noite|um abraco|abraco|abracos|abs|ate mais|ate logo|amem|deus abencoe|pela atencao|pelo retorno|pela ajuda|pela resposta|desde ja|a voce|a voces|voce|voces|mesmo|entao|pelo contato|por enquanto)$/;

/** Só agradecimento, "ok" ou despedida — não pede resposta de ninguém. */
export function ehCortesia(texto: string): boolean {
  const t = normalizar(texto)
    .replace(/[^\p{L}\s,.!;\n]/gu, " ")
    .trim();
  if (!/\p{L}/u.test(t)) return !/[?\d]/.test(texto); // só emoji
  if (texto.includes("?") || t.length > 80) return false;
  // Quebra em pedaços conhecidos: "Ok, muito obrigado pela atenção!" → 3 pedaços.
  const palavras = t.split(/[\s,.!;]+/).filter(Boolean);
  let i = 0;
  while (i < palavras.length) {
    let casou = 0;
    for (let n = Math.min(3, palavras.length - i); n > 0; n--) {
      if (PALAVRA_CORTESIA.test(palavras.slice(i, i + n).join(" "))) {
        casou = n;
        break;
      }
    }
    if (!casou) return false;
    i += casou;
  }
  return true;
}

// ── Travas da resposta da Heloísa ────────────────────────────────────────────
// Aparam o texto; nunca impedem o envio. Repetição e promessa de contato pedem
// uma segunda tentativa à IA (heloisa.ts) antes de aparar.

/** Parte em frases, sem quebrar "R$ 1.200" nem "1º RI". */
function frases(paragrafo: string): string[] {
  return paragrafo.split(/(?<=[.!?…])\s+(?=[\p{Lu}\d"“(])/u);
}

/** Reaplica `f` a cada parágrafo e descarta os que ficaram vazios. */
function porParagrafo(texto: string, f: (frases: string[]) => string[]): string {
  return texto
    .split(/\n{2,}/)
    .map((p) => f(frases(p.trim())).join(" ").trim())
    .filter((p) => /[\p{L}\p{N}]/u.test(p))
    .join("\n\n");
}

const RE_PROMESSA_CONTATO =
  /\b((vai|vao|ira|deve|devem|pode|ja vai|ja vao) (te |lhe )?(entrar em contato|chamar|ligar|procurar|retornar|responder|falar (com voce|contigo))|(entra|entrara|entrarao) em contato|(te|lhe) (chama|liga|retorna|procura|responde)|(fala|falara) (com voce|contigo)|ja (avisei|passei|encaminhei|repassei|acionei|notifiquei|deixei avisad)|vou (avisar|passar|encaminhar|repassar|acionar|chamar) ((o|a|para|pra|ao|seu|tudo|isso) )*(consultor|equipe|rodrigo|gabriel|time|caso|responsavel)|retorno (em breve|ainda hoje))/;

/** O cliente não quer que liguem: nada de oferecer o consultor na resposta. */
export function recusaLigacao(texto: string): boolean {
  return /\b(nao|nem|sem|ninguem)\b[^.!?]{0,30}\b(liga|ligar|ligue|liguem|ligando|ligacao|ligacoes|telefone)\b/.test(normalizar(texto));
}

/** O cliente quer a conversa por ligação, não por vídeo. */
export function prefereTelefone(texto: string): boolean {
  return (
    /\b(por|no|pelo|via) (telefone|ligacao)\b|\b(me|pode) lig(a|ar|ue|uem)\b|\bele (me )?liga\b/.test(normalizar(texto)) &&
    !recusaLigacao(texto)
  );
}

/** "ninguém entra em contato com ela", "nem os bancos vão ligar": o contrário de prometer. */
const RE_NINGUEM_PROCURA =
  /\b(ninguem|nem [^.!?,]{1,40}?|nao|nunca)( (se|te|lhe|vai|vao|vou|vamos|ira|irao|iremos))* (entr(a|am|amos|ar) em contato|(lig|fal|mand|cham|procur)(a|am|amos|ar)|escrev(e|em|emos|er))\b/g;
export const semNegarContato = (normalizado: string) => normalizado.replace(RE_NINGUEM_PROCURA, " ");

/** A IA prometeu contato de alguém? Quem escreve isso, com hora, é o sistema. */
export function prometeContato(texto: string): boolean {
  return RE_PROMESSA_CONTATO.test(semNegarContato(normalizar(texto)));
}

/** Tira só as frases que prometem contato. Perguntas ficam. */
export function semPromessaDeContato(texto: string): string {
  return porParagrafo(texto, (fs) => fs.filter((f) => f.includes("?") || !prometeContato(f)));
}

const RE_ELOGIO =
  /^(?:perfeito|[óo]timo|[óo]tim[ao] pergunta|excelente|maravilha|show(?: de bola)?|que bom|que [óo]timo|legal|muito bem|boa|certo|entendi|combinado|bacana)(?:,?\s+\p{Lu}[\p{L}'’-]*)?\s*[!.]+\s*(?:🙂|😊|👍|✅)?\s*/iu;

/** "Perfeito, Marina! Qual o valor…" → "Qual o valor…". Só o elogio, fica. */
export function semElogioInicial(texto: string): string {
  const resto = texto.replace(RE_ELOGIO, "").trim();
  if (!/\p{L}/u.test(resto)) return texto;
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

/** Tira o vocativo quando a mensagem anterior já chamou o cliente pelo nome. */
export function semNomeRepetido(texto: string, primeiroNome: string, anterior: string | null): string {
  if (!primeiroNome || !anterior || !normalizar(anterior).includes(normalizar(primeiroNome))) return texto;
  const n = primeiroNome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const semVocativo = texto
    .replace(new RegExp(`^${n},\\s+`, "iu"), "")
    .replace(new RegExp(`,\\s*${n}(?=\\s*[!.?,:)]|\\s*$)`, "giu"), "");
  return semVocativo.charAt(0).toUpperCase() + semVocativo.slice(1);
}

const RE_PERGUNTA_SOCIAL = /^(tudo (bem|bom|certo)|como (vai|esta|voce esta)|tudo bem com voce)\b/;

/**
 * Uma pergunta por mensagem: ficam as frases até a primeira pergunta de verdade;
 * as perguntas seguintes saem (o roteiro volta a elas). "Se não, de quem é?"
 * completa a anterior e fica.
 */
export function umaPergunta(texto: string): string {
  if ((texto.match(/\?/g) ?? []).length < 2) return texto;
  let jaPerguntou = false;
  return porParagrafo(texto, (fs) =>
    fs.filter((f) => {
      if (!f.includes("?")) return true;
      if (RE_PERGUNTA_SOCIAL.test(normalizar(f))) return true;
      if (!jaPerguntou) {
        jaPerguntou = true;
        return true;
      }
      return /^(se (nao|sim)|ou|e se)\b/.test(normalizar(f)) && f.length < 60;
    }),
  );
}

/** Quase a mesma mensagem de antes? (palavras em comum) */
export function quaseIgual(a: string, b: string | null): boolean {
  if (!b) return false;
  const palavras = (t: string) => new Set(normalizar(t).match(/[\p{L}\p{N}]{3,}/gu) ?? []);
  const pa = palavras(a);
  const pb = palavras(b);
  if (pa.size < 6 || pb.size < 6) return false;
  let comuns = 0;
  for (const p of pa) if (pb.has(p)) comuns++;
  return comuns / Math.max(pa.size, pb.size) >= 0.8;
}

/** Todas as aparas de estilo, na ordem. Nunca devolve vazio para texto com conteúdo. */
export function aparar(
  texto: string,
  p: {
    primeiroNome: string;
    anterior: string | null;
    /** O contato já foi combinado com hora: repetir não é prometer. */
    contatoCombinado?: boolean;
  },
): string {
  let t = texto.trim();
  for (const f of [
    (x: string) => (p.contatoCombinado ? x : semPromessaDeContato(x)),
    (x: string) => semElogioInicial(x),
    (x: string) => semNomeRepetido(x, p.primeiroNome, p.anterior),
    (x: string) => umaPergunta(x),
  ]) {
    const novo = f(t).trim();
    if (/\p{L}/u.test(novo)) t = novo;
  }
  return t;
}

/**
 * Alguém quer conferir se um contato é mesmo da Credios (botão da página
 * credios.com.br/e-a-credios, ou "isso é golpe?").
 */
export function querConferirContato(texto: string): boolean {
  return /\bgolpe|\bfraude|contato em nome d[ae] credios|confirmar se [ée] de voc[êe]s|[ée] (mesmo )?a credios mesmo/i.test(texto);
}
