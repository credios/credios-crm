// Motor de qualificação do SDR (Heloísa). Decide se um lead pode AGENDAR uma
// reunião automaticamente, com base na política da Credios. Lógica pura e
// determinística — a IA junta os fatos (cadastro + conversa) e chama isto.
//
// Resultado:
//  - qualificado: passou em TODOS os critérios → pode rotear + agendar.
//  - reprovados:  critério(s) que FALHARAM → vai pra fila MANUAL (não agenda).
//  - faltando:    dado(s) ainda não confirmados → a IA precisa perguntar antes.
//  - recusaDefinitiva: imóvel que a Credios NÃO aceita como garantia (rural;
//    terreno fora de condomínio — decisão do owner, 26/11/2026; lote com dívida
//    na loteadora — 24/12/2026). Só esses casos viram "desqualificado"; o resto
//    que reprova continua indo pra fila manual.
//
// Limiares vêm da política central (src/lib/politica-credito.ts).

import {
  LTV_MAX,
  REUNIAO_MIN_CREDITO_CENTAVOS,
  SALDO_MAX_RATIO,
  rendaQualificaCentavos,
  saldoForaDaPolitica,
} from "@/lib/politica-credito";

/**
 * Classe do imóvel confirmada NA CONVERSA (a IA preenche). Vale mais que o
 * tipo do simulador: o cliente marca "Terreno" e depois conta que já tem casa
 * construída, ou marca "Outro" e é uma chácara.
 */
export type ClasseImovel =
  | "residencial"
  | "comercial"
  | "terreno_em_condominio"
  | "terreno_fora_condominio"
  | "rural"
  | "outro";

export type RecusaImovel = "rural" | "terreno_fora_condominio" | "lote_divida_loteadora";

/** O lote ainda tem dívida com a loteadora (quem vendeu o lote)? */
export type DividaLoteadora = "sim" | "nao" | "nao_sei";

const ROTULO_CLASSE: Record<ClasseImovel, string> = {
  residencial: "residencial (casa ou apartamento)",
  comercial: "comercial",
  terreno_em_condominio: "terreno dentro de condomínio",
  terreno_fora_condominio: "terreno fora de condomínio",
  rural: "rural",
  outro: "outro tipo",
};
const PREFIXO_MARCA = "[WhatsApp] Imóvel confirmado pelo cliente: ";

/**
 * Linha gravada em `leads.tipo_imovel_detalhes` quando o cliente diz na
 * conversa que tipo de imóvel é. Persiste a resposta entre turnos sem coluna
 * nova (a IA só devolve o campo no turno em que descobre) e o consultor lê no
 * detalhe do lead. A última linha vale.
 */
export function marcaClasseImovel(c: ClasseImovel): string {
  return `${PREFIXO_MARCA}${ROTULO_CLASSE[c]}`;
}

/** Classe confirmada antes na conversa (última marca gravada), ou null. */
export function classeConfirmada(detalhes: string | null | undefined): ClasseImovel | null {
  if (!detalhes) return null;
  let achada: ClasseImovel | null = null;
  for (const linha of detalhes.split("\n")) {
    if (!linha.startsWith(PREFIXO_MARCA)) continue;
    const rotulo = linha.slice(PREFIXO_MARCA.length).trim();
    const c = (Object.keys(ROTULO_CLASSE) as ClasseImovel[]).find((k) => ROTULO_CLASSE[k] === rotulo);
    if (c) achada = c;
  }
  return achada;
}

const PREFIXO_DIVIDA = "[WhatsApp] Lote com dívida na loteadora: ";
const ROTULO_DIVIDA: Record<DividaLoteadora, string> = {
  sim: "sim",
  nao: "não",
  nao_sei: "cliente não sabe",
};

/** Mesma ideia da marca do tipo de imóvel: guarda a resposta entre os turnos. */
export function marcaDividaLoteadora(d: DividaLoteadora): string {
  return `${PREFIXO_DIVIDA}${ROTULO_DIVIDA[d]}`;
}

/** Última resposta gravada sobre a dívida com a loteadora, ou null. */
export function dividaLoteadoraConfirmada(
  detalhes: string | null | undefined,
): DividaLoteadora | null {
  const linha = (detalhes ?? "").split("\n").findLast((l) => l.startsWith(PREFIXO_DIVIDA));
  if (!linha) return null;
  const rotulo = linha.slice(PREFIXO_DIVIDA.length).trim();
  return (Object.keys(ROTULO_DIVIDA) as DividaLoteadora[]).find((k) => ROTULO_DIVIDA[k] === rotulo) ?? null;
}

// Tipo do cadastro: só o próprio campo decide "rural" (o simulador não tem essa
// opção hoje; o consultor pode marcar). No texto livre, só termos inequívocos —
// e mesmo assim viram pergunta, não recusa: bairro "Chácara Klabin" ou "Sítio
// Cercado" não é imóvel rural.
const RE_RURAL_TIPO = /\b(rural|fazenda|s[ií]tio|ch[aá]cara|gleba)\b/i;
// Sem \b no início: em JS ele não trata "á" como letra ("área rural" falhava).
const RE_RURAL_DETALHE = /(^|[^\p{L}])((im[oó]vel|[aá]rea|zona|propriedade|matr[ií]cula) rural|fazenda)(?!\p{L})/iu;
const RE_TERRENO = /\b(terreno|lote)\b/i;
const RE_OUTRO = /^outros?$/i;

export type FatosQualificacao = {
  // do cadastro
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
  saldoDevedorCentavos: number | null;
  situacaoImovel: string | null; // "Quitado" | "Financiado" | ...
  tipoImovel: string | null; // "Casa de rua" | "Apartamento" | "Terreno" | "Outro" | ...
  /** Texto livre do simulador/consultor sobre o imóvel (Terreno/Outro). */
  detalhesImovel?: string | null;
  /** Renda do titular (simulador). Sem renda = não bloqueia (fail-open). */
  rendaMensalCentavos?: number | null;
  /** Renda do cônjuge, só quando ele compõe renda. */
  rendaConjugeCentavos?: number | null;
  // da conversa (a IA preenche)
  temImovelGarantia: boolean | null; // cliente tem imóvel pra dar em garantia?
  imovelRegularizado: "sim" | "nao" | "nao_sei" | null;
  pendenciaBloqueante: boolean | null; // inventário/penhora/disputa/bloqueio?
  /** Perguntado sobre pendência, ele respondeu que não sabe. */
  pendenciaNaoSabe?: boolean;
  classeImovel?: ClasseImovel | null;
  /** Só para lote/terreno. Sem valor = vale a marca gravada em `detalhesImovel`. */
  dividaLoteadora?: DividaLoteadora | null;
  /** O cliente disse se o imóvel é financiado (vale mais que o simulador). */
  imovelFinanciado?: boolean | null;
};

export type ResultadoQualificacao = {
  qualificado: boolean;
  reprovados: string[]; // critérios que falharam (→ manual)
  faltando: string[]; // dados a confirmar (→ IA pergunta)
  recusaDefinitiva: RecusaImovel | null;
  /**
   * Preenchido só quando TUDO o que pesa contra é algo que o cliente não sabe
   * e a matrícula responde. No atendimento por IA esse caso segue para os
   * documentos (nas conversas simuladas de 27/12/2026, "acho que tem matrícula"
   * tirava o cliente da Heloísa); fora dele, vai para o consultor.
   */
  aConferir: string[];
};

function ehFinanciado(f: FatosQualificacao): boolean {
  if (f.imovelFinanciado === true) return true;
  if (f.imovelFinanciado === false) return false;
  if (f.situacaoImovel && /financ/i.test(f.situacaoImovel)) return true;
  return (f.saldoDevedorCentavos ?? 0) > 0;
}

/**
 * Classe efetiva do imóvel: a do turno atual; senão a confirmada antes na
 * conversa (marca gravada); senão o que dá pra inferir do cadastro.
 * "terreno" = ainda não sabemos se é em condomínio; "rural_provavel" = o
 * cadastro sugere rural e é preciso confirmar.
 */
export function classeEfetiva(
  f: FatosQualificacao,
): ClasseImovel | "terreno" | "rural_provavel" | null {
  if (f.classeImovel) return f.classeImovel;
  const det = f.detalhesImovel ?? "";
  const confirmada = classeConfirmada(det);
  if (confirmada) return confirmada;
  const tipo = f.tipoImovel ?? "";
  if (RE_RURAL_TIPO.test(tipo)) return "rural";
  if (RE_TERRENO.test(tipo)) return "terreno";
  if (RE_RURAL_DETALHE.test(det)) return "rural_provavel";
  return null;
}

/**
 * Terreno ou lote: o que falta saber antes de mandar a simulação. Quem recebia o
 * PDF e só depois a recusa por dever à loteadora saía chateado (conversa
 * simulada de 27/12/2026). Null = não é lote, ou já se sabe tudo.
 */
export function perguntaAntesDaSimulacao(l: {
  tipoImovel: string | null;
  tipoImovelDetalhes: string | null;
}): string | null {
  const classe = classeConfirmada(l.tipoImovelDetalhes);
  if (classe ? classe !== "terreno_em_condominio" : !RE_TERRENO.test(l.tipoImovel ?? "")) return null;
  if (!classe) return "O terreno fica dentro de um condomínio?";
  return dividaLoteadoraConfirmada(l.tipoImovelDetalhes) ? null : "O lote já está quitado com a loteadora?";
}

/** No atendimento por IA segue para os documentos: aprovado, ou só com o que a matrícula responde. */
export function podeSeguirNoPiloto(r: ResultadoQualificacao): boolean {
  return r.qualificado || r.aConferir.length > 0;
}

const NAO_SABE_MATRICULA = "cliente não sabe se a matrícula está em dia (conferir no documento)";
const FALTA_PENDENCIA = "se há pendência jurídica no imóvel";

export function avaliarQualificacao(f: FatosQualificacao): ResultadoQualificacao {
  const reprovados: string[] = [];
  const faltando: string[] = [];
  const aConferir: string[] = [];
  let recusaDefinitiva: RecusaImovel | null = null;

  // 0. Tipo de imóvel aceito como garantia (owner, 26/11/2026): rural nunca;
  //    terreno só dentro de condomínio.
  const classe = classeEfetiva(f);
  if (classe === "rural") {
    recusaDefinitiva = "rural";
    reprovados.push("imóvel rural (fora da política)");
  } else if (classe === "terreno_fora_condominio") {
    recusaDefinitiva = "terreno_fora_condominio";
    reprovados.push("terreno fora de condomínio (fora da política)");
  } else if (classe === "terreno") {
    faltando.push("se o terreno fica dentro de um condomínio");
  } else if (classe === "rural_provavel") {
    faltando.push("se o imóvel fica em área urbana ou rural");
  }

  // 0b. Lote com dívida na loteadora não é aceito, nem em condomínio (owner,
  //     24/12/2026). Pergunta sempre: o simulador não tem essa opção e quem
  //     deve à loteadora costuma marcar "Quitado".
  const divida = f.dividaLoteadora ?? dividaLoteadoraConfirmada(f.detalhesImovel);
  if (classe === "terreno" || classe === "terreno_em_condominio") {
    if (divida === "sim") {
      recusaDefinitiva = "lote_divida_loteadora";
      reprovados.push("lote com dívida na loteadora (fora da política)");
    } else if (divida === "nao_sei") {
      reprovados.push("cliente não sabe se o lote tem dívida na loteadora (conferir)");
    } else if (divida == null) {
      faltando.push("se o lote já está quitado com a loteadora");
    }
  } else if (divida === "sim" && recusaDefinitiva == null) {
    // O imóvel não é (ou não sabemos se é) um lote: o consultor decide.
    reprovados.push("dívida com a loteadora (conferir)");
  }

  // 1. Tem imóvel pra dar em garantia (não só "quer comprar")
  if (f.temImovelGarantia === false) reprovados.push("não possui imóvel para dar em garantia");
  else if (f.temImovelGarantia == null) faltando.push("se possui imóvel para garantia");

  // 2. Crédito ≥ piso de reunião
  if (f.valorCreditoCentavos == null) faltando.push("valor do crédito");
  else if (f.valorCreditoCentavos < REUNIAO_MIN_CREDITO_CENTAVOS)
    reprovados.push("crédito abaixo de R$ 100.000");

  // 3. LTV ≤ 60% (precisa do valor do imóvel)
  if (f.valorImovelCentavos == null || f.valorImovelCentavos <= 0) {
    faltando.push("valor do imóvel (para o LTV)");
  } else if (f.valorCreditoCentavos != null) {
    const ltv = f.valorCreditoCentavos / f.valorImovelCentavos;
    if (ltv > LTV_MAX) reprovados.push(`LTV ${Math.round(ltv * 100)}% acima de 60%`);
  }

  // 4. Imóvel regularizado
  if (f.imovelRegularizado == null) faltando.push("se o imóvel está regularizado");
  else if (f.imovelRegularizado === "nao_sei") {
    reprovados.push(NAO_SABE_MATRICULA);
    aConferir.push(NAO_SABE_MATRICULA);
  } else if (f.imovelRegularizado !== "sim") reprovados.push("imóvel não regularizado");

  // 5. Sem pendência bloqueante
  if (f.pendenciaBloqueante == null) {
    faltando.push(FALTA_PENDENCIA);
    if (f.pendenciaNaoSabe) aConferir.push(FALTA_PENDENCIA);
  }
  else if (f.pendenciaBloqueante === true) reprovados.push("pendência jurídica no imóvel");

  // 6. Se financiado: saldo devedor abaixo de 50% do valor do imóvel — mesma
  //    régua do funil (unificação de 09/07/2026; antes reunia só até 25%).
  if (ehFinanciado(f)) {
    if (f.saldoDevedorCentavos == null) faltando.push("saldo devedor do financiamento");
    else if (f.valorImovelCentavos && f.valorImovelCentavos > 0) {
      if (saldoForaDaPolitica(f.saldoDevedorCentavos, f.valorImovelCentavos)) {
        const pct = Math.round((f.saldoDevedorCentavos / f.valorImovelCentavos) * 100);
        reprovados.push(
          `saldo devedor ${pct}% do imóvel — no limite de ${Math.round(SALDO_MAX_RATIO * 100)}% ou acima`,
        );
      }
    }
  }

  // 7. Tipo "Outro"/"Outros" → revisão manual (o simulador grava "Outro";
  //    antes só "Outros" era reconhecido e o caso passava direto).
  if (f.tipoImovel && RE_OUTRO.test(f.tipoImovel.trim()) && recusaDefinitiva == null) {
    reprovados.push('tipo de imóvel "Outros" (fora da política padrão — revisar)');
  }

  // 8. Renda (régua do funil, a mesma da agenda pública: R$ 5 mil do titular
  //    ou R$ 8 mil somando com o cônjuge). Sem renda informada não bloqueia.
  if (f.rendaMensalCentavos != null) {
    if (!rendaQualificaCentavos(f.rendaMensalCentavos, f.rendaConjugeCentavos ?? 0)) {
      reprovados.push("renda abaixo da política (R$ 5 mil titular / R$ 8 mil com cônjuge)");
    }
  }

  return {
    qualificado: reprovados.length === 0 && faltando.length === 0,
    reprovados,
    faltando,
    aConferir: [...reprovados, ...faltando].every((p) => aConferir.includes(p)) ? aConferir : [],
    recusaDefinitiva,
  };
}
