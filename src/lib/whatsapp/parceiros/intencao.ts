// O que a pessoa quer, por palavras e sem IA: ser parceira, crédito para si,
// parar de receber ou apagar os dados. Puro.
//
// Regra da casa: quem só quer crédito nunca cai no fluxo de parceiro. Sinal de
// crédito próprio vence qualquer "parceiro", "comissão" ou "indicar"; na dúvida,
// a Heloísa pergunta uma vez. As frases que decidiram estas regras estão em
// tests/heloisa-parceiros-intencao.test.ts: mudou aqui, acrescente a frase lá.

import { ehPedidoDeParada } from "@/lib/whatsapp/guardas";

export function semAcento(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sem acento, com as abreviações e os erros de digitação mais comuns desfeitos. */
function arrumar(texto: string): string {
  return semAcento(texto)
    .replace(/\b(?:vcs?|voce|ces|voceis)\b/g, "voces")
    .replace(/\b(?:pra|p)(?= )/g, "para")
    .replace(/\bpr(os?|as)\b/g, "para $1")
    .replace(/\b(?:q|k)u?e?r(o|ia)\b/g, "quer$1")
    .replace(/\bpar(?:ss?|c)ei?r([oa]s?)\b/g, "parceir$1")
    .replace(/\bpar(?:ss?|c)ei?ri(as?)\b/g, "parceri$1")
    .replace(/\bcomi(?:ss?|c)(ao|oes)\b/g, "comiss$1")
    .replace(/\bimprestimo/g, "emprestimo");
}

// ── Crédito para a própria pessoa ───────────────────────────────────────────

const QUER =
  "(?:quero|queria|queremos|gostaria de|preciso|precisamos|precisava|necessito|pretendo|busco|procuro|atras de)";
const IMOVEL = "(?:imovel|casa|apto|apartamento|ap|terreno|lote|sitio|predio|sala|galpao)";

/** "Meu imóvel", "crédito para mim": é da pessoa, mesmo que ela cite um cliente. */
const CREDITO_MEU = [
  `\\b(?:meu|minha|nosso|nossa) ${IMOVEL}\\b`,
  `\\bdou (?:o |a |meu |minha |um |uma )?${IMOVEL}\\b`,
  `\\b(?:tenho|com) (?:um |uma |o |a )?${IMOVEL} (?:propri[oa] )?quitad[oa]\\b`,
  "\\bmeu (?:credito|emprestimo|financiamento|refinanciamento|pedido)\\b",
  "\\bminha (?:simulacao|divida|obra|proposta|renda|analise|parcela)\\b",
  "\\b(?:credito|emprestimo|dinheiro)(?: e)? para (?:mim|eu|a gente|minha|meu)\\b",
  "\\bme empresta\\w*\\b",
  "\\bsimulei\\b|\\bsimulacao que (?:eu )?(?:fiz|faco|preenchi)\\b",
  "\\bcompor (?:a )?renda\\b",
].map((p) => new RegExp(p));

/** Os mesmos verbos servem a quem pede para um cliente: aí não contam. */
const CREDITO_QUERIDO = [
  `\\b${QUER}(?: (?:e|so|mesmo|muito|de|do|o|um|uma|pegar|fazer|conseguir|contratar|tomar|solicitar|pedir|esse|este|falar|saber|sobre))* (?:credito|emprestimo|financiamento|refinanciamento|dinheiro|capital|grana|simulacao)\\b`,
  "\\b(?:pegar|conseguir|levantar|contratar|tomar|solicitar|receber) (?:um |uma |o |esse |este )?(?:credito|emprestimo|dinheiro|refinanciamento)\\b",
  `\\b(?:${QUER}|levantar|pegar|conseguir|liberar|emprest\\w+)(?: (?:de|uns|um|o|valor|ate|pegar|levantar))* (?:r\\$ ?)?(?:\\d|(?:cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|meio|um|dois) mil)`,
  `\\b(?:${QUER}|vou|para) (?:re)?financiar\\b|\\bcapital de giro\\b|\\bquitar (?:minhas?|meus?|as|umas) `,
  "\\b(?:quero|queria|preciso|vou|pedi|fiz|faco|preenchi|gostaria de)(?: (?:so|de|a|uma|outra|fazer))* simula\\w+\\b",
  "\\b(?:so|sobre|do|pelo) (?:o )?emprestimo\\b|\\bemprestimo (?:do|para o) condominio\\b",
].map((p) => new RegExp(p));
const PARA_CLIENTE =
  /\bpara (?:(?:um|uma|uns|os?|as?|meus?|minhas?|alguns|varios|outros?) )*clientes?\b|\bclientes? (?:que|querendo|precisando|interessad)/;

function creditoProprio(t: string): boolean {
  return CREDITO_MEU.some((p) => p.test(t)) || (!PARA_CLIENTE.test(t) && CREDITO_QUERIDO.some((p) => p.test(t)));
}

/** Quer crédito para si, com todas as letras. */
export const pedeCreditoProprio = (texto: string): boolean => creditoProprio(arrumar(texto));

/** Quer crédito para si ou fala do pedido que já tem na Credios. */
export function falaDoProprioCredito(texto: string): boolean {
  const t = arrumar(texto);
  if (creditoProprio(t)) return true;
  if (/\b(?:clientes?|comiss|parceir|parceri|indic)/.test(t)) return false;
  return /\b(?:matricula|iptu|holerites?|imposto de renda|irpf|escritura|extratos? banc\w+|documentos? (?:do|da|dos) (?:meu|minha|imovel|casa)|para mim|qual (?:e )?a (?:taxa|parcela)|(?:o|do) (?:credito|emprestimo) (?:foi|saiu|ja)|fui aprovad[oa]|minha reuniao)\b/.test(
    t,
  );
}

/** Mais aberto: qualquer menção a crédito. Para quem volta dias depois. */
export function mencionaCredito(texto: string): boolean {
  return (
    falaDoProprioCredito(texto) ||
    /\b(?:credito|emprestimo|(?:re)?financia\w+|simula\w+|taxas?|juros|parcelas?)\b/.test(arrumar(texto))
  );
}

// ── Parceria ────────────────────────────────────────────────────────────────

const PROFISSIONAIS =
  "(?:corretor(?:es|as?)?|imobiliarias?|contador(?:es|as?)?|advogad[oa]s?|administradoras|assessor(?:es|as?)?|correspondentes?|sindicos profissionais)";

/** De quem, que não a Credios: "parceiro do meu primo", "parceira numa loja". */
const DE_OUTRO = new RegExp(
  "^ (?:" +
    "d[eao]s? (?!(?:a )?(?:credios|voces|programa|negocios?|indicac|credito|condominio|equipe|time|area|empresa\\b(?! d)))" +
    "|com (?!(?:a )?(?:credios|voces)\\b)" +
    "|n[ao]s? (?!(?:credios|indicac|credito|condominio|dois|duas|cgi|home|garantia|area|regiao|programa))" +
    "|num|numa|em (?:um|uma|sua|minha (?!cidade|regiao))\\b" +
    "|del[ea]s?\\b" +
    ")|^ (?:bancari|financeir|conjuge|amoros|ha \\d)",
);

const SER_PARCEIRO =
  /\b(?:ser|sermos|virar|tornar|tornar-me|torno|viro|serei|cadastrar como|cadastro como|entrar como|atuar como)(?: (?:um|uma|o|a|os|as|seu|sua|novo|nova|corretora?|mais))* parceir[oa]s?\b/g;
const SOU_PARCEIRO = /\b(?:sou|somos)(?: (?:um|uma))? parceir[oa]s?\b/g;
const SOU_DE_VOCES = /\b(?:sou|somos)(?: (?:um|uma))? parceir[oa]s? (?:d[ea] )?(?:voces|credios)\b/;

const PROGRAMA =
  /\b(?:programas?|pagina|site|area|equipe|time|rede|grupo|portal|cadastro|cadastrar|contrato|link|acesso|login|senha)(?: (?:de|do|dos|da|das|como|para|o|os|ser))* (?:parceir[oa]s?|parcerias?|indicac(?:ao|oes))\b(?! (?:agricola|rural|com (?!(?:a )?(?:credios|voces)\b)|que (?:eu )?(?:assinei|fiz|tenho|tinha) com (?!(?:a )?(?:credios|voces)\b)))/;

const NEGOCIO = "(?:clientes?|negocios?|operac\\w+|casos?|leads?)";
const QUANTOS = "(?: (?:um|uma|uns|umas|meus?|minhas?|alguns|algumas|novos?|novas?|os|as|o|a|mais|outros?|varios))*";
const INDICAR = [
  // "indico clientes", "quero indicar um cliente", "como mando um cliente novo?"
  `(?<!\\bme )\\b(?:indicar|indico|indicando|indicaria|indicacao de|indicacoes de|repassar|repasso)${QUANTOS} ${NEGOCIO}\\b`,
  `\\b(?:mando|mandar|encaminhar|trazer|levar|captar|captando)${QUANTOS} clientes?\\b`,
  `\\b${NEGOCIO} (?:para|que quero|que posso|que eu quero) indicar\\b`,
  // "quero indicar", "como funciona para corretor indicar?"
  "\\b(?:quero|queria|gostaria de|posso|pretendo|como|corretora?|corretores) indicar(?: para voces| voces)?(?=[,.;!?]|$| e (?:ganh|receb))",
  "\\bindicar\\b[^.!?]{0,30}\\b(?:ganh|receb|comiss)\\w*",
].map((p) => new RegExp(p));

const TRABALHAR = [
  "\\b(?:quero|queria|queremos|gostaria de|podemos|posso|vamos|interesse em|tem como|como(?: faco para| posso| a gente)?)(?: \\w+)? trabalh\\w+ (?:junto|com (?:a )?(?:voces|credios)|para (?:a )?(?:voces|credios))",
  "\\ba gente (?:pode )?trabalha\\w* junto",
  "\\brepresentar (?:a credios|voces)\\b",
  "\\bsub(?:s|e)?tabelec\\w+|\\bsubestabelec\\w+",
  "\\b(?:sou|somos|atuo como|trabalho como) correspondente\\b",
  "\\boferecer\\b[^.!?]{0,60}\\b(?:clientes?|em parceria)\\b",
  "\\b(?:aceitam|cadastram|procuram|buscam|trabalham com) (?:novos |novas )?(?:parceir[oa]s?|indicac(?:ao|oes))\\b",
].map((p) => new RegExp(p));

const SOU_PROFISSIONAL = new RegExp(
  `\\b(?:sou|somos|trabalho como) ${PROFISSIONAIS}\\b|\\btenho (?:um |uma )?(?:imobiliaria|contabilidade|escritorio|administradora)\\b`,
);
const TEM_CLIENTES = /\b(?:tenho|meus?|uns|varios|alguns|muitos|um)(?: \w+)? clientes?\b/;

const GANHO = [
  "\\b(?:pagam?|pagaria|dao|oferecem|ganho|ganhar|ganharia|recebo|receberia)\\b[^.!?]{0,30}\\b(?:comiss(?:ao|oes)|indicac(?:ao|oes)|indicando|quem indica)\\b(?! d[eao] (?:cartorio|corretor|imobiliaria|banco))",
  `\\bcomiss(?:ao|oes)\\b[^.!?]{0,20}\\b(?:para (?:o |os |um )?${PROFISSIONAIS}|(?:para|de|do|dos|por) (?:o |os |um )?(?:parceir\\w+|quem indica|indica\\w+))\\b`,
  "\\b(?:eu|a gente|quanto) (?:ganho|ganha)\\b|\\bganhar (?:algo|com isso|por isso)\\b",
].map((p) => new RegExp(p));
/** A comissão que preocupa o cliente é a que ele pagaria. */
const COMISSAO_DO_CLIENTE =
  /\bcobr\w+\b[^.!?]{0,30}\bcomiss|\bcomiss\w+\b[^.!?]{0,40}\b(?:cobr\w+|para pagar|em cima|sai d[oe]|do meu)\b|\b(?:corretor|imobiliaria)\b[^.!?,]{0,15}\bganh\w+|\bpag(?:o|ar) (?:a |uma |alguma )?comiss/;

/** "Fulano me indicou", "me passou o contato": veio como cliente. */
const FOI_INDICADO =
  /\b(?:me indic(?:ou|aram|ado)|fui indicad[oa]|indic(?:ou|aram) voces|me passou|me passaram|mandou eu|parceir[oa] de voces (?:me|mandou))\b/;

const NEGA =
  /\bnao (?:quero|queria|gostaria de|pretendo|tenho interesse em|sou|pedi|solicitei|e|preciso)(?: (?:mais|ser|virar|me|tornar|fazer|de|uma?|a|sobre|nenhum|nenhuma|essa))* parce(?:ir|ri)/;

/** Quem quer vender para a Credios ou trabalhar nela não é parceiro. */
const FORNECEDOR =
  /\b(?:agencia (?:de|digital)|podcast|patrocin\w+|permuta|trafego pago|influenciador\w*|influencer\w*|publicidade|divulgacao (?:no|na|em|do|da|para)|(?:temos|tenho|somos|vendo|vendemos|oferecemos|desenvolvemos) (?:um |uma |a )?(?:sistema|software|plataforma|crm|startup|empresa de (?:tecnologia|marketing|cobranca))|representante d[aeo]|nossos servicos|curriculo|vagas?|emprego|processo seletivo)\b/;

const PARCERIA_DE_OUTRO = new RegExp(
  `^ (?:(?:de voces )?(?:com|entre) (?!(?:a )?(?:credios|voces)\\b|${PROFISSIONAIS}\\b)|que (?:eu )?(?:assinei|fiz|tenho|tinha) com (?!(?:a )?(?:credios|voces)\\b)|agricola|rural|nenhuma|n[oa]s? (?:pagamento|valor|taxa|juros|preco|compra|financiamento|obra|construcao)|d[eo] (?:banco|casal|vida)\\b|d[eao] (?:meu|minha|nosso|nossa|um|uma)\\b|para (?:eu |mim |a gente )?(?:financiar|comprar|construir|reformar|pagar|conseguir|pegar|quitar)\\b)`,
);
/** "Meu corretor tem parceria com vocês": quem tem é outra pessoa. */
const TERCEIRO_TEM =
  /\b(?:corretora?|imobiliaria|contadora?|advogad[oa]|gerente|rapaz|moca|pessoal|amig[oa]|genro|nora|prim[oa]|irma|irmao|cunhad[oa]|sogr[oa]|marido|esposa|vizinh[oa]|administradora|construtora|banco|itau|caixa|ele|ela|sociedade)\b(?:(?!voces)[^.!?,]){0,40}\b(?:tem|tinha|fez|faz|em)(?: uma)? $/;
const PERGUNTA_OU_QUER =
  /\b(?:quero|queria|gostaria|interess\w+|propor|proposta|fazer|fechar|firmar|falar|conversar|saber|informac\w+|duvidas?|funciona|entender|explic\w+|tem|existe|oferec\w+|trabalh\w+|sobre|conhecer|ter|busco)\b[^.!?]{0,45}$/;

/** Alguma ocorrência do padrão que não seja sobre outra pessoa. */
function comACredios(t: string, padrao: RegExp): boolean {
  return [...t.matchAll(padrao)].some((m) => !DE_OUTRO.test(t.slice(m.index + m[0].length)));
}

function falaDeParceria(t: string): "claro" | "ambiguo" | null {
  if (/^(?:(?:oi|ola|bom dia|boa tarde|boa noite)\W+)?(?:parcerias?|parceiros)\W*$/.test(t)) return "claro";
  let ficou: "ambiguo" | null = null;
  for (const m of t.matchAll(/\bparcerias?\b/g)) {
    const antes = t.slice(0, m.index);
    const depois = t.slice(m.index + m[0].length);
    if (PARCERIA_DE_OUTRO.test(depois) || TERCEIRO_TEM.test(antes)) continue;
    if (PERGUNTA_OU_QUER.test(antes) || /^ com (?:a )?(?:credios|voces)\b/.test(depois)) return "claro";
    ficou = "ambiguo";
  }
  return ficou;
}

/**
 * Pode ser parceiro, pode não ser: portal também é o dos documentos do cliente,
 * e quem indica um amigo talvez só esteja sendo gentil.
 */
const TALVEZ =
  /\bpara (?:um|uns|meus?|o|os|alguns) clientes?\b|\btenho (?:um |uns |varios )?clientes?\b|\btem parceiros\b|\bganhar dinheiro com\b|\bportal\b[^.!?]{0,40}\b(?:entrar|acess\w+|senha|login|abr\w+)\b|\b(?:entrar|acess\w+|senha|login|abrir)\b[^.!?]{0,40}\bportal\b|\b(?:esqueci|perdi|redefinir|recuperar) (?:a )?(?:minha )?senha\b|\bminhas? comiss|\bcomissoes\b|\b(?:tem|qual)(?: \w+){0,2} comissao\b|(?<!\bme )\bindicar (?:um |uma |meu |minha |o |alguem|voces)(?![^.!?]*\b(?:imovel|casa|apartamento|apto|terreno|avalista|fiador)\b)/;

export type Intencao = "claro" | "ambiguo" | "nada";

/**
 * "claro" entra na conversa de parceiro; "ambiguo" pede a pergunta de desempate;
 * "nada" segue no atendimento de cliente.
 */
export function intencaoDeParceria(texto: string): Intencao {
  // Cônjuge, sócio ou corretor de alguém: "meu parceiro também assina?".
  const t = arrumar(texto).replace(
    /(?<!\b(?:ser|virar|tornar) )\b(?:meu|minha|nosso|nossa) parceir[oa]s?\b/g,
    "terceiro",
  );
  if (!t || NEGA.test(t) || FORNECEDOR.test(t)) return "nada";

  const comTodasAsLetras = comACredios(t, SER_PARCEIRO) || PROGRAMA.test(t) || INDICAR.some((p) => p.test(t));
  const temClientes = SOU_PROFISSIONAL.test(t) && TEM_CLIENTES.test(t);
  if (creditoProprio(t)) return comTodasAsLetras || temClientes || SOU_DE_VOCES.test(t) ? "ambiguo" : "nada";
  if (comTodasAsLetras) return "claro";
  if (FOI_INDICADO.test(t) || COMISSAO_DO_CLIENTE.test(t)) return "nada";

  const parceria = falaDeParceria(t);
  if (
    parceria === "claro" ||
    temClientes ||
    comACredios(t, SOU_PARCEIRO) ||
    TRABALHAR.some((p) => p.test(t)) ||
    GANHO.some((p) => p.test(t))
  ) {
    return "claro";
  }
  return parceria ?? (TALVEZ.test(t) || SOU_PROFISSIONAL.test(t) ? "ambiguo" : "nada");
}

export type Assunto = "credito" | "parceiro" | "os_dois";

/**
 * Resposta à pergunta "é sobre um crédito para você ou sobre ser parceiro da
 * Credios?". Crédito em qualquer forma vence. Não respondeu: com pedido em
 * andamento é crédito; sem ele, "não vejo as comissões" pende para a parceria.
 */
export function escolherAssunto(texto: string, temPedido: boolean): Assunto {
  const t = arrumar(texto)
    // O produto que o parceiro indica não é crédito para ele.
    .replace(/\bcredito (?:de |para |com |do )?(?:o )?(?:condominios?|garantia|imobiliario)\b/g, "produto")
    .replace(/\bnao (?:e|quero|preciso)\b[^,.;!?]{0,20}\b(?:credito|emprestimo|parcerias?|parceir[oa]s?)\b/g, "");
  if (/\b(?:os dois|as duas|ambos|ambas|os 2|as 2)\b/.test(t)) return "os_dois";
  const numero = t.match(/^(?:a |o |opcao )?([12])\W*$/)?.[1];
  if (numero) return numero === "1" ? "credito" : "parceiro";
  if (
    /\b(?:credito|emprestimo|financiamento|dinheiro|simulacao|a primeira|o primeiro)\b/.test(t) ||
    creditoProprio(t)
  ) {
    return "credito";
  }
  if (/\b(?:parceir[oa]s?|parcerias?|indicar|a segunda|o segundo|segunda opcao)\b/.test(t)) return "parceiro";
  if (/\bsou (?:corretora?|contadora?|advogad[oa]|correspondente)\b/.test(t)) return "parceiro";
  const intencao = intencaoDeParceria(texto);
  return intencao === "claro" || (intencao === "ambiguo" && !temPedido) ? "parceiro" : "credito";
}

// ── Parar, apagar os dados, voltar ──────────────────────────────────────────

/**
 * "Fiz o meu cadastro", "já me cadastrei", "recebi o e-mail do cadastro". Vale
 * para quem escreve de um número que não é o do cadastro: o roteiro não recomeça.
 */
export function disseQueSeCadastrou(texto: string): boolean {
  const t = semAcento(texto).replace(/\s+/g, " ");
  if (/\bnao (?:\w+ ){0,2}(?:fiz|terminei|conclui|consegui|preenchi|enviei|cadastrei)\b|\bcadastro (?:de|do|da) (?:um |uma |meu |minha )?cliente\b/.test(t)) {
    return false;
  }
  return (
    /\b(?:fiz|terminei|conclui|completei|enviei|mandei|preenchi|acabei de (?:fazer|terminar|concluir|completar|enviar|mandar|preencher)) (?:\w+ ){0,2}cadastro\b/.test(t) ||
    /\bme cadastrei\b/.test(t) ||
    /\brecebi o e ?-?mail (?:\w+ ){1,2}cadastro\b/.test(t)
  );
}

/** Direito de exclusão (LGPD). Vem antes do "pare": apagar o cadastro é mais que silêncio. */
export function pediuExclusao(texto: string): boolean {
  const t = arrumar(texto);
  if (/\bnao (?:quero )?(?:exclu|apag|delet|remov|cancel)/.test(t)) return false;
  return (
    /\b(?:exclu\w+|apag\w+|delet\w+|remov\w+|elimin\w+|cancel\w+|encerr\w+|tira\w*)\b[^.!?]{0,25}\b(?:cadastro|dados|conta|informac\w+)\b/.test(
      t,
    ) || /\bexclusao (?:dos|de|do) (?:meus? )?(?:dados|cadastro|conta)\b/.test(t)
  );
}

/** O "pare" de sempre e os jeitos de dizer isso que aparecem nesta conversa. */
export function pediuParada(texto: string): boolean {
  if (ehPedidoDeParada(texto)) return true;
  const t = arrumar(texto)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length > 90 || /\bnao (?:quero |precisa |e para )?(?:parar|pare)\b/.test(t)) return false;
  const MENSAGEM = "(?:msgs?|mensagem|mensagens|lembretes?|avisos?)";
  return [
    `\\b(?:para de|(?:pare|parem|parar|chega)(?: por favor| pfv| pf)?(?: de| com)?)(?: me)? ?(?:mandar|enviar|escrever|incomodar|encher|${MENSAGEM})\\b`,
    "^(?:pare|parem|para|chega)(?: com isso| por favor| pfv| pf)+$",
    `\\bnao (?:me )?(?:mand|envi|escrev|cham)\\w*(?: me)?(?: mais)?(?: nenhuma?)? ${MENSAGEM}\\b(?! (?:por|no) e ?mail)`,
    `\\bnao quero (?:mais )?(?:receber )?(?:mais )?(?:nenhuma? |essas? |esses? )?${MENSAGEM}\\b`,
  ].some((p) => new RegExp(p).test(t));
}

/** Depois do "pare": pedido claro para voltar. "Oi" ou uma dúvida não bastam. */
export function pediuParaRetomar(texto: string): boolean {
  const t = arrumar(texto);
  if (/\bnao (?:quero|precisa|e para|pode)\b|\bsem (?:receber|mensage|msg|lembrete)|\bvoltar atras\b/.test(t)) return false;
  if (pediuExclusao(texto) || pediuParada(texto) || /\b(?:apag|exclu|cancel)/.test(t)) return false;
  return (
    /\b(?:quero|queria|gostaria de|posso|podemos|vamos|bora|da para|pode) (?:re)?(?:continuar|retomar|voltar|seguir|terminar|concluir|finalizar)\b/.test(
      t,
    ) ||
    /\b(?:retomar|continuar|terminar|concluir|finalizar) (?:o |a |com o |com a |meu |nosso )*(?:cadastro|parceria|conversa|contrato)\b/.test(
      t,
    ) ||
    /\bpode (?:voltar a )?(?:me )?(?:mandar|enviar|escrever|responder)\b/.test(t) ||
    intencaoDeParceria(texto) === "claro"
  );
}
