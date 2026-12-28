// O valor da operação que a pessoa citou, em reais, para a conta da comissão.
// Regra da casa: conta só com o valor inteiro. Sobrou número que não dá para
// ler ("1 mi e 200", "1 milhão e pouco")? Nenhum valor, e sai só a regra. Puro.

import { semAcento } from "./intencao";

const NUMEROS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50,
  sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200,
  trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700,
  oitocentos: 800, novecentos: 900,
};
const MILHAO = /^(?:milh(?:ao|oes)|mi|mm|kk)$/;
const MIL = /^(?:mil|k)$/;
/** Número que conta outra coisa: "60 meses", "3 clientes". */
const UNIDADE =
  /^(?:mes(?:es)?|anos?|dias?|horas?|semanas?|vez(?:es)?|x|parcelas?|clientes?|imove(?:l|is)|casas?|apartamentos?|aptos?|unidades?|condominios?|operac(?:ao|oes)|contratos?|negocios?|pessoas?|produtos?|metros?|m)$/;
/** O que pode ficar entre um valor e o número que ainda faz parte dele. */
const LIGACAO = /^(?:e|a|ou|ate|mais|de|,|-|\/)$/;
/** "1 milhão e pouco" e "mais de 1 milhão" podem passar para a outra faixa. */
const APROXIMADO_DEPOIS = /^e (?:pouc[oa]s?|tal|tant[oa]s?|algum[as]*|uns|umas|quebrados?|picos?)\b/;
const APROXIMADO_ANTES = /\b(?:(?<!ou )(?:mais|acima|menos|abaixo) (?:de|do que|que)|pass(?:a|ar|ou|ando) de|superior a|maior que)(?: (?:uns|umas|r\$))* ?$/;

const IMOVEL =
  "(?:imove(?:l|is)|casa|apartamento|apto|ape|terreno|lote|sala|galpao|predio|cobertura|sobrado|propriedade)";
/** "Imóvel de", "casa que vale uns", "avaliado em": o número é do imóvel. */
const DO_IMOVEL_ANTES = new RegExp(
  `(?:\\b${IMOVEL}(?: \\w+){0,3}? (?:de|por|em|e|foi|val(?:e|ia|endo)|custa)|\\b(?:avaliad[oa]|avaliacao|vale|valendo|valia)(?: \\w+)?)(?: (?:de|em|por|uns|umas|quase|cerca de|mais ou menos|r\\$))* ?$`,
);
const IMOVEL_CITADO = new RegExp(`(?<!garantia de )\\b${IMOVEL}\\b`, "g");
const OPERACAO_CITADA =
  /\b(?:credito|emprestimo|operac\w+|financiament\w+|pegar|pega|pegou|tomar|levantar|liberad?\w*|precis\w+|contrat\w+|solicit\w+|quer|condominio)\b/g;
const DO_IMOVEL_DEPOIS = new RegExp(`^(?:de|em|e o valor d[oa]|o|a) ${IMOVEL}\\b`);

type Token = { t: string; ini: number; fim: number };
type Trecho = { de: number; ate: number };

const ultimaPosicao = (re: RegExp, texto: string) => [...texto.matchAll(re)].at(-1)?.index ?? -1;

function lerLiteral(t: string): number | null {
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d+(?:[.,]\d{1,2})?$/.test(t)) return Number(t.replace(",", "."));
  return null;
}

/** Valores de operação citados, na ordem. Vazio também quando sobrou número não entendido. */
export function valoresEmReais(texto: string): number[] {
  // Documento, telefone, CEP, e-mail, endereço e data têm números que não são valor.
  const t = semAcento(texto)
    .replace(/\S+@\S+|https?:\/\/\S+/g, " ; ")
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b\d{5}-\d{3}\b/g, " ; ")
    .replace(/\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-\d{2}|\+?\(?\d{2}\)? ?9?\d{4}[- ]\d{4}\b/g, " ; ");
  const tk: Token[] = [...t.matchAll(/r\$|\d+(?:[.,]\d+)*|[a-z]+|[^\s\w]/g)].map((m) => ({
    t: m[0],
    ini: m.index,
    fim: m.index + m[0].length,
  }));
  const em = (i: number) => tk[i]?.t ?? "";

  /** "250", "duzentos e cinquenta": o número antes da escala. */
  const numero = (i: number): { v: number; ate: number; literal: boolean } | null => {
    if (/^\d/.test(em(i))) {
      const v = lerLiteral(em(i));
      return v === null ? null : { v, ate: i + 1, literal: true };
    }
    if (!Object.hasOwn(NUMEROS, em(i))) return null;
    let v = NUMEROS[em(i)]!;
    let menor = v;
    let j = i + 1;
    for (;;) {
      const k = em(j) === "e" ? j + 1 : j;
      const parte = Object.hasOwn(NUMEROS, em(k)) ? NUMEROS[em(k)]! : 0;
      // Dezena depois de centena, unidade depois de dezena: "duzentos e cinquenta".
      if (!parte || (menor >= 100 ? parte >= 100 : menor >= 20 ? parte >= 10 : true)) break;
      v += parte;
      menor = parte;
      j = k + 1;
    }
    return { v, ate: j, literal: false };
  };

  /** "R$ 1,2 milhão", "um milhão e duzentos mil", "800k", "1.200.000". */
  const valor = (i: number): { v: number; ate: number } | null => {
    const cifrao = em(i) === "r$";
    let j = cifrao ? i + 1 : i;
    let v: number;
    if (em(j) === "meio" && MILHAO.test(em(j + 1))) {
      v = 500_000;
      j += 2;
    } else {
      const n = numero(j);
      if (!n) return null;
      j = n.ate;
      if (MILHAO.test(em(j))) {
        v = n.v * 1_000_000;
        j += 1;
        if (em(j) === "e" && em(j + 1) === "meio" && Number.isInteger(n.v)) {
          v += 500_000;
          j += 2;
        } else {
          const resto = numero(em(j) === "e" ? j + 1 : j);
          if (resto && resto.v < 1_000 && MIL.test(em(resto.ate))) {
            if (!Number.isInteger(n.v)) return null;
            v += resto.v * 1_000;
            j = resto.ate + 1;
          }
        }
      } else if (MIL.test(em(j))) {
        v = n.v * 1_000;
        j += 1;
      } else {
        const emReais = em(j) === "reais" || (em(j) === "de" && em(j + 1) === "reais");
        // "1.200.000" e "900000" já são o valor inteiro; "1.200" pode ser qualquer coisa.
        const inteiro = n.literal && n.v >= 10_000 && (n.v < 10_000_000 || em(j - 1).includes("."));
        if (!cifrao && !emReais && !inteiro) return null;
        v = n.v;
      }
    }
    if (em(j) === "de" && em(j + 1) === "reais") j += 2;
    else if (em(j) === "reais") j += 1;
    return { v: Math.round(v * 100) / 100, ate: j };
  };

  const valores: (Trecho & { v: number })[] = [];
  const soltos: Trecho[] = [];
  for (let i = 0; i < tk.length; ) {
    const achado = valor(i);
    const n = achado ? null : numero(i);
    const porcento = n && (em(n.ate) === "%" || (em(n.ate) === "por" && em(n.ate + 1) === "cento"));
    if (achado) valores.push({ v: achado.v, de: i, ate: achado.ate });
    else if (porcento) soltos.push({ de: i, ate: n.ate + (em(n.ate) === "%" ? 1 : 2) });
    else if (/^\d/.test(em(i)) || em(i) === "meio" || (n && !/^uma?$/.test(em(i)))) {
      const ate = n?.ate ?? i + 1;
      if (!UNIDADE.test(em(ate))) soltos.push({ de: i, ate });
    }
    i = achado?.ate ?? n?.ate ?? i + 1;
  }

  const ligados = (a: Trecho, b: Trecho) => {
    const [x, y] = a.de < b.de ? [a, b] : [b, a];
    return tk.slice(x.ate, y.de).every((m) => LIGACAO.test(m.t));
  };
  const operacoes: number[] = [];
  for (const [i, x] of valores.entries()) {
    const antes = t.slice(0, tk[x.de]!.ini);
    const depois = t.slice(tk[x.ate - 1]!.fim).trimStart();
    if (soltos.some((s) => ligados(s, x))) return [];
    if (APROXIMADO_DEPOIS.test(depois) || APROXIMADO_ANTES.test(antes)) return [];
    // "1 milhão, 200 mil" e "1 milhão mais 200 mil": um valor ou dois?
    const anterior = valores[i - 1];
    if (anterior && anterior.v >= 1_000_000 && x.v < 1_000_000 && /^(?:,|mais|e mais|)$/.test(tk.slice(anterior.ate, x.de).map((m) => m.t).join(" "))) return [];
    const doImovel =
      !/^de (?:credito|emprestimo)\b/.test(depois) &&
      (DO_IMOVEL_ANTES.test(antes) ||
        DO_IMOVEL_DEPOIS.test(depois) ||
        ultimaPosicao(IMOVEL_CITADO, antes) > ultimaPosicao(OPERACAO_CITADA, antes));
    if (!doImovel && x.v > 0) operacoes.push(x.v);
  }
  return [...new Set(operacoes)];
}
