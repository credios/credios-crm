// Quem quer falar de parceria. Regra por palavras, sem IA e conservadora: na
// dúvida a pessoa segue no atendimento de cliente, porque quem só quer crédito
// nunca pode cair no fluxo de parceiro. Pura, testada em
// tests/heloisa-parceiros-intencao.test.ts.

export function semAcento(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

const CREDIOS = "(a |da |de |na |com )?(credios|voces|vcs|ces|vc)";

/**
 * O que não pode vir depois de "parceiro(a)": de quem (que não a Credios), onde,
 * ou de que tipo. "Sou parceiro numa construtora", "ser parceira do meu irmão".
 */
const DEPOIS_NAO = `(?! (d[eao]s? (?!credios|voces|vcs|ces|negocios?\\b|indicac)|del[ea]s?\\b|n[oa]s?\\b(?! (dois|duas|condominio))|num|numa|com (?!${CREDIOS})|bancari|financeir|conjuge|amoros|em (?:uma?|minha|sua)))`;
const PARCEIRO = `parceir[oa]s?\\b${DEPOIS_NAO}`;

/** "parceria com o banco", "parceria com a construtora" não é com a gente. */
const PARCERIA = `parcerias?\\b(?! com (?!${CREDIOS}))(?! (entre|d[eo] (banco|casal|vida))\\b)`;

const PADROES = [
  // "quero ser parceiro", "como faço para virar parceira", "me tornar parceiro"
  `\\b(ser|virar|tornar|me tornar|tornar-me|torno|viro|serei) (um |uma |o |a )?(novo |nova )?${PARCEIRO}`,
  // "sou parceiro da Credios", "já sou parceira, esqueci a senha"
  `\\b(sou|somos) (um |uma )?${PARCEIRO}(?= ${CREDIOS}| (e|mas|ai|aqui|ja|cadastrad[oa])\\b|[,.;!]|$)`,
  `\\bprogramas? de (parceir[oa]s?|parcerias?)\\b`,
  `\\b(cadastro|cadastrar|cadastrar-me|cadastrado|cadastrada|contrato|portal|link|area|acesso|login|senha) (de |do |dos |da |das |como |para |pra )(ser )?(parceir[oa]s?|parcerias?)\\b`,
  // "quero fazer parceria", "tenho interesse na parceria", "saber mais sobre a parceria"
  `\\b(quero|queria|gostaria|interesse|interessad[oa]|propor|proposta|fazer|fechar|firmar|falar|conversar|saber|informac(ao|oes)|duvidas?)\\b[^.!?]{0,40}\\b${PARCERIA}`,
  `\\bparcerias? com ${CREDIOS}\\b`,
  // "indico clientes", "quero indicar um cliente", "ganhar comissão por indicação"
  `\\b(indicar|indico|indicando|indicaria) (um |uma |uns |meus? |minhas? |alguns |novos |os meus |os |mais )?clientes?\\b`,
  `\\bindicac(ao|oes) de clientes?\\b`,
  `\\bcomiss(ao|oes)\\b[^.!?]{0,25}\\bindica|\\bindica[a-z]*\\b[^.!?]{0,25}\\bcomiss(ao|oes)\\b`,
  `\\b(aceitam|cadastram|procuram|buscam) (novos |novas )?${PARCEIRO}`,
].map((p) => new RegExp(p));

/** "Parceria para financiar a minha obra": quer crédito, não ser parceiro. */
const PARCERIA_PARA_SI =
  /\bparceri[a-z]* (para|pra) (eu |mim |a gente )?(financiar|comprar|construir|reformar|pagar|conseguir|pegar|quitar)\b/;

/** "Não quero ser parceiro" fala do assunto, mas não é pedido. */
const NEGA = /\bnao (quero|queria|gostaria de|pretendo|tenho interesse em|sou)( mais)? ((ser|virar|me tornar|fazer) )?(um |uma |a )?parce(ir|ri)/;

export function intencaoDeParceria(texto: string): boolean {
  const t = semAcento(texto);
  if (!t || NEGA.test(t) || PARCERIA_PARA_SI.test(t)) return false;
  return PADROES.some((p) => p.test(t));
}

/**
 * Resposta à pergunta "é sobre o seu crédito ou sobre ser parceiro da
 * Credios?". Só vira parceiro quem diz isso; todo o resto é o crédito.
 */
export function escolheuParceria(texto: string): boolean {
  const t = semAcento(texto);
  if (/\b(nao|nem)\b[^.,;!?]{0,20}\bparce(ir|ri)/.test(t)) return false;
  return /\b(parceir[oa]s?|parcerias?|indicar clientes?|os dois|as duas|ambos|segund[oa] opcao|a segunda|o segundo)\b/.test(t);
}

/** Depois do "pare": pedido claro para voltar. "Oi" ou uma dúvida não bastam. */
export function pediuParaRetomar(texto: string): boolean {
  const t = semAcento(texto);
  if (/\bnao (quero|precisa|e para|pode)\b/.test(t)) return false;
  return (
    /\b(quero|queria|gostaria de|posso|podemos|vamos|bora|da para|pode) (re)?(continuar|retomar|voltar|seguir|terminar|concluir|finalizar)\b/.test(t) ||
    /\b(retomar|continuar|terminar|concluir|finalizar) (o |a |com o |com a |meu |nosso )*(cadastro|parceria|conversa|contrato)\b/.test(t) ||
    /\bpode (voltar a )?(me )?(mandar|enviar|escrever|responder)\b/.test(t) ||
    intencaoDeParceria(texto)
  );
}
