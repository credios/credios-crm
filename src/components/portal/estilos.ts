/** Contorno de foco visível, igual em toda a página do cliente. */
export const FOCO =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

/** Ação secundária em texto. Área de toque de 44 px sem empurrar a linha. */
export const BOTAO_TEXTO = `relative cursor-pointer rounded-md font-semibold text-blue-700 underline decoration-blue-300 underline-offset-4 after:absolute after:-inset-3 hover:decoration-blue-700 ${FOCO}`;
