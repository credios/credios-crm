// "Sim" que cadastra. O cadastro só é gravado com uma confirmação curta e
// inteira, reconhecida por lista fechada e sem IA: qualquer palavra a mais ("sim,
// só troca o nome", "sim" seguido de "espera") não confirma. Puro.

import { semAcento } from "./intencao";

const CERTO = "(?:certo|certos|certa|certinh[oa]|corret[oa]s?|ok|perfeito|em ordem|bom|otimo|joia)";
const ESTA = "(?:esta|estao|ta|tao|ficou|e)";

/** Cada uma, sozinha, já confirma. */
const CONFIRMA = [
  "sim", "s", "ss", "isso(?: mesmo| ai)?", "e isso(?: mesmo| ai)?", "exato", "exatamente", "correto", "certo", "certinho",
  "perfeito", "ok", "okay", "okey", "beleza", "blz", "positivo", "claro", "com certeza", "agora sim", "fechado",
  "confirm(?:o|ado|ada|a)", "confere", "concordo", "de acordo", "autorizo", "autorizado",
  "pode(?: (?:sim|ser|ir|fazer|seguir|concluir|finalizar|cadastrar|confirmar|continuar|prosseguir|mandar))*",
  `(?:(?:os |meus )?dados )?(?:tudo )?${ESTA} (?:tudo |todos )?${CERTO}`, `tudo ${CERTO}`, "dados corretos",
];
/** Podem acompanhar a confirmação sem mudar nada. */
const ACOMPANHA = [
  "(?:e )?(?:nao precisa(?: de)?|nao tem|sem|nao ha|nada)(?: mais)?(?: nada)?(?: a| para| que)? (?:mudar|mudanca|corrigir|alterar|trocar)(?: (?:mais )?nada)?",
  "(?:nao tem|nao ha|sem)(?: nenhum| nada)? (?:erros?|errado)", "nada (?:errado|a corrigir)",
  "por favor", "pfv?", "obrigad[oa]", "obg", "valeu", "vlw", "muito", "(?:o |meu |com o )?cadastro", "heloisa", "e", "ja", "entao",
];
/** Mais compridas primeiro: "não precisa mudar nada" sai inteira. */
const algumaDe = (l: string[], modo = "") =>
  new RegExp(`(?<![a-z0-9])(?:${[...l].sort((a, b) => b.length - a.length).join("|")})(?![a-z0-9])`, modo);
const RE_CONFIRMA = algumaDe(CONFIRMA);
const RE_ACEITAS = algumaDe([...CONFIRMA, ...ACOMPANHA], "g");
const RE_ACOMPANHA = algumaDe(ACOMPANHA, "g");

const limpar = (texto: string) =>
  semAcento(texto.replace(/[👍👌✅]\p{Emoji_Modifier}?/gu, " ok "))
    .replace(/[^a-z0-9? ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A mensagem inteira é uma confirmação, sem sobrar nada. */
export function confirmou(texto: string): boolean {
  const t = limpar(texto);
  return !t.includes("?") && RE_CONFIRMA.test(t) && t.replace(RE_ACEITAS, " ").trim() === "";
}

const RESSALVA =
  /\b(?:porem|mas|so que|exceto|menos|tirando|errad\w+|incorret\w+|erro|troc\w+|mud\w+|corrig\w+|corre[cs]\w+|alter\w+|esper[ae]|pera(?:i|e)?|calma|aguard\w+|falt(?:ou|a)|outr[oa]|na verdade|alias|nao (?:e|eh|esta|ta|era|confere|bate|foi))\b|^(?:(?:ah|opa|ih|sim|ok) )*nao\b/;

/** Há algo a mudar no resumo. "Sem nada a mudar" não conta. */
export function temRessalva(texto: string): boolean {
  return RESSALVA.test(limpar(texto).replace(RE_ACOMPANHA, " ").replace(/\s+/g, " ").trim());
}
