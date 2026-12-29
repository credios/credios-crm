// Ajuda para o cliente achar cada documento, na página do pedido (piloto de
// atendimento por IA). Puro: tests/portal-ajuda.test.ts.

/**
 * Do mais fácil de achar ao mais trabalhoso. Quem manda o primeiro documento
 * tem muito mais chance de mandar o resto: a página abre pelo que a pessoa já
 * tem à mão, e a matrícula, que às vezes precisa ser pedida, fica por último.
 */
const DO_MAIS_FACIL = [
  "identidade",
  "conjuge_identidade",
  "conjuge_contato",
  "iptu",
  "holerites",
  "conjuge_holerites",
  "conjuge_proventos",
  "extratos_bancarios",
  "conjuge_extratos",
  "saldo_devedor",
  "extrato_pj",
  "conjuge_extrato_pj",
  "irpf",
  "conjuge_irpf",
  "contrato_social",
  "conjuge_contrato_social",
  "proprietaria_contrato_social",
  "proprietario_identidade",
  "declaracao_faturamento",
  "quitacao_loteadora",
  "matricula",
];

export function doMaisFacil<T extends { key: string }>(itens: T[]): T[] {
  const lugar = (k: string) => {
    const i = DO_MAIS_FACIL.indexOf(k);
    return i < 0 ? DO_MAIS_FACIL.length : i;
  };
  return [...itens].sort((a, b) => lugar(a.key) - lugar(b.key));
}

/** Documento que a pessoa costuma ter em papel: a câmera vem primeiro. */
const EM_PAPEL: ReadonlySet<string> = new Set([
  "identidade",
  "conjuge_identidade",
  "proprietario_identidade",
  "iptu",
  "comprovante_residencia",
  "certidao_nascimento",
  "certidao_casamento",
  "certidao_averbada",
  "fotos_imovel",
]);
export const costumaSerPapel = (key: string) => EM_PAPEL.has(key);

/** RG e CNH: depois da primeira foto, o que falta costuma ser o verso. */
export const temVerso = (key: string) => key === "identidade" || key.endsWith("_identidade");

const EXTRATO =
  "No aplicativo do banco, abra o extrato, escolha o período e procure por “exportar”, “compartilhar” ou “PDF”. Pode ser um arquivo por mês.";
const CONTRATO =
  "O contador da empresa costuma ter. Também dá para pedir na Junta Comercial do estado.";
const IMPOSTO =
  "Se um contador faz a declaração, peça a ele os dois arquivos em PDF. Se não, eles estão no programa da Receita ou no aplicativo Meu Imposto de Renda, com a conta gov.br.";

export type OndeEncontrar = { texto: string; site?: { nome: string; url: string } };

const ONDE: Record<string, OndeEncontrar> = {
  iptu: {
    texto: "É o carnê que a prefeitura manda todo ano. Se não achar, o site da prefeitura costuma ter a segunda via.",
  },
  extratos_bancarios: { texto: EXTRATO },
  conjuge_extratos: { texto: EXTRATO },
  extrato_pj: { texto: EXTRATO },
  conjuge_extrato_pj: { texto: EXTRATO },
  irpf: { texto: IMPOSTO },
  conjuge_irpf: { texto: IMPOSTO },
  contrato_social: { texto: CONTRATO },
  conjuge_contrato_social: { texto: CONTRATO },
  proprietaria_contrato_social: { texto: CONTRATO },
  quitacao_loteadora: { texto: "Se não tiver, peça o termo de quitação à loteadora." },
  matricula: {
    texto:
      "Costuma estar junto da escritura ou do contrato de compra. Se não achar, o cartório de registro de imóveis emite outra, também pela internet. O cartório cobra uma taxa.",
    site: { nome: "Pedir pelo site dos cartórios", url: "https://ridigital.org.br" },
  },
};

/** Onde a pessoa acha o documento; null quando a descrição do item já basta. */
export function ondeEncontrar(key: string): OndeEncontrar | null {
  return ONDE[key] ?? null;
}
