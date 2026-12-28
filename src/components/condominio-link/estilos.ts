import { FOCO } from "@/components/portal/estilos";

/** Botões da página de documentos (portal), no mesmo tamanho. */
const BOTAO = `inline-flex min-h-14 cursor-pointer items-center justify-center rounded-xl px-6 py-3 text-center text-lg leading-snug font-semibold ${FOCO}`;
export const BOTAO_CHEIO = `${BOTAO} bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800`;
export const BOTAO_LINHA = `${BOTAO} border-2 border-charcoal-300 bg-white text-blue-700 hover:border-blue-700`;

/** No quadro escuro da parcela. */
export const FOCO_CLARO = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white";
export const BOTAO_BRANCO = `${BOTAO} bg-white text-blue-950 hover:bg-blue-100 ${FOCO_CLARO}`;
export const BOTAO_LINHA_CLARA = `${BOTAO} border-2 border-blue-300 text-white hover:border-white hover:bg-blue-900 ${FOCO_CLARO}`;
export const TEXTO_CLARO = `relative cursor-pointer rounded-md font-semibold text-white underline decoration-blue-300 underline-offset-4 after:absolute after:-inset-3 hover:decoration-white ${FOCO_CLARO}`;

/** Painel branco: de borda a borda no celular, como na página de documentos. */
export const PAINEL = "-mx-5 overflow-hidden border-y border-ivory-subtle bg-white sm:mx-0 sm:rounded-2xl sm:border";

/** A linha toda é o botão da opção; o foco aparece por dentro dela. */
export const OPCAO =
  "cursor-pointer has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-blue-700 has-checked:bg-blue-50 motion-safe:transition-colors motion-safe:duration-120";
export const RADIO = "size-5.5 shrink-0 cursor-pointer accent-blue-700 outline-none";

/** O número nunca se separa do "R$", do "CNPJ" nem de "parcelas", "dias" e "meses" no fim da linha. */
export const semQuebra = (texto: string): string =>
  texto.replace(/(R\$|CNPJ) /g, "$1\u00a0").replace(/(\d) (parcelas|dias|meses|mil|milhão|milhões)\b/g, "$1\u00a0$2");
