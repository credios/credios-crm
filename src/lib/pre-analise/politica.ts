// PRÉ-ANÁLISE DE CRÉDITO — regras da política (puras, sem banco nem IA).
// A IA só EXTRAI dados dos documentos; quem decide o semáforo é este código.
// Decisões do owner (26/11/2026):
//  - só no CRM (nunca vai pro cliente);
//  - idade máxima de 80 anos ao fim do contrato;
//  - comprometimento de renda: teto de 30%, com flexibilidade (empresário,
//    imóvel de alto padrão, valores mais altos) → acima de 30% é ALERTA, não
//    impeditivo;
//  - penhora e indisponibilidade na matrícula são IMPEDITIVOS.
// Testado em tests/pre-analise.test.ts.

import { LTV_MAX, SCORE_MINIMO_REUNIAO } from "@/lib/politica-credito";

export const IDADE_MAXIMA_FIM_CONTRATO = 80;
export const COMPROMETIMENTO_TETO = 0.3;
/** Renda comprovada abaixo disto da declarada → alerta. */
const COMPROVADA_MIN_RATIO = 0.7;
/** Valor informado acima de N× o venal do IPTU → alerta (avaliação pode vir menor). */
const VENAL_MULTIPLO_ALERTA = 3;
/** Sinais de flexibilidade no comprometimento. */
const ALTO_PADRAO_IMOVEL_REAIS = 2_000_000;
const VALOR_ALTO_CREDITO_REAIS = 1_000_000;

export const TIPOS_ONUS = [
  "alienacao_fiduciaria",
  "hipoteca",
  "penhora",
  "indisponibilidade",
  "usufruto",
  "inalienabilidade",
  "acao_judicial",
  "arrolamento",
  "outro",
] as const;
export type TipoOnus = (typeof TIPOS_ONUS)[number];

const ONUS_IMPEDITIVO = new Set<TipoOnus>(["penhora", "indisponibilidade"]);
const ROTULO_ONUS: Record<TipoOnus, string> = {
  alienacao_fiduciaria: "alienação fiduciária",
  hipoteca: "hipoteca",
  penhora: "penhora",
  indisponibilidade: "indisponibilidade",
  usufruto: "usufruto",
  inalienabilidade: "cláusula de inalienabilidade",
  acao_judicial: "ação judicial averbada",
  arrolamento: "arrolamento",
  outro: "outro ônus",
};

/** O que a IA extraiu dos documentos (zero / "" = não encontrado). */
export type DadosExtraidos = {
  matricula: {
    lida: boolean;
    /** Veio a matrícula inteira (com o fecho)? Ausente em análises antigas. */
    completa?: boolean;
    paginas_faltando?: string;
    data_aquisicao?: string;
    numero: string;
    cartorio: string;
    data_certidao: string; // AAAA-MM-DD ou ""
    proprietarios: { nome: string; documento: string }[];
    onus: { tipo: TipoOnus; ativo: boolean; descricao: string }[];
  };
  iptu: { lido: boolean; endereco: string; area_construida_m2: number; valor_venal: number };
  titular: { nome: string; cpf: string; data_nascimento: string };
  conjuge: { nome: string; cpf: string; data_nascimento: string };
  ir_titular: {
    lido: boolean;
    renda_tributavel_anual: number;
    rendimentos_isentos_anual: number;
    imovel_declarado: boolean;
    dividas_declaradas: number;
  };
  extratos_titular: {
    lidos: boolean;
    meses: number;
    /** Média só das entradas que se repetem (sem depósitos pontuais). */
    media_recorrente_mensal?: number;
    entradas_pontuais?: { data: string; valor: number; descricao: string }[];
    /** Análises antigas: média de todas as entradas. */
    media_entradas_mensal?: number;
    sinais_aperto: string[];
  };
  renda_conjuge: { renda_tributavel_anual: number; media_entradas_mensal: number };
  debitos_receita_pgfn?: { encontrado: boolean; descricao: string };
  companheiro_ou_conjuge_citado?: string;
  inconsistencias: (string | { texto: string; importante: boolean })[];
};

export type EntradaPolitica = {
  dados: DadosExtraidos;
  lead: {
    nome: string;
    conjugeNome: string | null;
    conjugeCompoeRenda: boolean | null;
    rendaDeclaradaMensal: number | null; // reais
    valorCredito: number | null; // reais
    valorImovel: number | null; // reais
    ocupacao: string | null;
    tipoPessoa: string | null;
    estadoCivil?: string | null;
    /** Nascimento do bureau (cadastro PF), se a IA não achou no documento. */
    nascimentoBureau: string | null;
  };
  score: number | null;
  /** Faixa de parcela da simulação no prazo considerado (reais/mês). */
  parcela: (prazoMeses: number) => { min: number; max: number } | null;
  prazoPadraoMeses: number;
  prazoMinimoMeses: number;
  hoje?: Date;
};

export type Nivel = "impeditivo" | "alerta" | "ok" | "sem_dado";
export type Indicador = { chave: string; rotulo: string; valor: string; nivel: Nivel; nota?: string };
export type Semaforo = "vermelho" | "amarelo" | "verde";

export type ResultadoPreAnalise = {
  semaforo: Semaforo;
  indicadores: Indicador[];
  impeditivos: string[];
  alertas: string[];
  /** Pontos que o consultor deve conferir (dados que faltaram). */
  conferir: string[];
  /** Informativos (divergências cadastrais etc.) — não mudam o semáforo. */
  observacoes?: string[];
};

/** Renda irregular no mês, avaliada pelo ano (owner, 29/11/2026). */
export function rendaIrregular(ocupacao: string | null, tipoPessoa: string | null): boolean {
  return /empres|aut[oô]nom|liberal/i.test(ocupacao ?? "") || tipoPessoa === "Pessoa Jurídica";
}

/** Compra do imóvel há menos que isto vira observação (não é impeditivo). */
const COMPRA_RECENTE_MESES = 12;
/** Certidão emitida há mais que isto: o banco pede outra na contratação. */
const CERTIDAO_ATUAL_DIAS = 30;
/** IR anual abaixo disto = "sem renda declarada". */
const IR_SEM_RENDA_ANUAL = 12_000;

// ── utilidades ────────────────────────────────────────────────────────────

const brl = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })
    .format(v)
    .replace(/\s/g, " ");
const pctTxt = (v: number) => `${(v * 100).toFixed(1).replace(".", ",")}%`;

/** "1965-03-10" ou "10/03/1965" → Date (meio-dia, sem fuso). */
export function parseData(s: string | null | undefined): Date | null {
  if (!s) return null;
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(t);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 12);
  return null;
}

export function idadeEm(nascimento: Date, hoje: Date): number {
  let idade = hoje.getFullYear() - nascimento.getFullYear();
  const antesDoAniversario =
    hoje.getMonth() < nascimento.getMonth() ||
    (hoje.getMonth() === nascimento.getMonth() && hoje.getDate() < nascimento.getDate());
  if (antesDoAniversario) idade--;
  return idade;
}

/** Prazo máximo (meses) pra terminar de pagar até os 80 anos. */
export function prazoMaximoPelaIdade(nascimento: Date, hoje: Date): number {
  const limite = new Date(nascimento);
  limite.setFullYear(limite.getFullYear() + IDADE_MAXIMA_FIM_CONTRATO);
  const meses =
    (limite.getFullYear() - hoje.getFullYear()) * 12 + (limite.getMonth() - hoje.getMonth()) -
    (limite.getDate() < hoje.getDate() ? 1 : 0);
  return Math.max(0, meses);
}

function normNome(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Mesmo nome? Primeiro + último nome batem (tolerante a nomes do meio). */
export function mesmoNome(a: string, b: string): boolean {
  const x = normNome(a).split(" ").filter(Boolean);
  const y = normNome(b).split(" ").filter(Boolean);
  if (!x.length || !y.length) return false;
  return x[0] === y[0] && x[x.length - 1] === y[y.length - 1];
}

/** Média recorrente dos extratos (análises antigas só tinham a média total). */
export function mediaRecorrente(d: DadosExtraidos): number {
  const e = d.extratos_titular;
  return e.lidos ? (e.media_recorrente_mensal ?? e.media_entradas_mensal ?? 0) : 0;
}

/**
 * Renda mensal comprovada: maior entre a renda ANUAL do IR ÷ 12 e a média das
 * entradas RECORRENTES dos extratos. Depósito pontual não conta como renda do
 * mês (caso real: R$ 50 mil isolados faziam R$ 2 mil/mês virarem R$ 18 mil).
 */
export function rendaComprovadaMensal(d: DadosExtraidos, incluirConjuge: boolean): number {
  const doIr = d.ir_titular.lido
    ? (d.ir_titular.renda_tributavel_anual + d.ir_titular.rendimentos_isentos_anual) / 12
    : 0;
  const dosExtratos = mediaRecorrente(d);
  let renda = Math.max(doIr, dosExtratos);
  if (incluirConjuge) {
    renda += Math.max(d.renda_conjuge.renda_tributavel_anual / 12, d.renda_conjuge.media_entradas_mensal);
  }
  return renda;
}

// ── política ──────────────────────────────────────────────────────────────

export function avaliarPreAnalise(e: EntradaPolitica): ResultadoPreAnalise {
  const hoje = e.hoje ?? new Date();
  const d = e.dados;
  const indicadores: Indicador[] = [];
  const impeditivos: string[] = [];
  const alertas: string[] = [];
  const conferir: string[] = [];

  const observacoes: string[] = [];

  // 0. Débito na Receita Federal / PGFN → impeditivo (owner, 29/11/2026)
  if (d.debitos_receita_pgfn?.encontrado) {
    impeditivos.push(
      `Débito em aberto na Receita Federal/PGFN${d.debitos_receita_pgfn.descricao ? ` (${d.debitos_receita_pgfn.descricao})` : ""}.`,
    );
    conferir.push("Pedir certidão negativa (CND) atualizada da Receita/PGFN.");
    indicadores.push({ chave: "receita", rotulo: "Receita/PGFN", valor: "débito em aberto", nivel: "impeditivo" });
  }

  // 1. Ônus na matrícula
  const incompleta = d.matricula.lida && d.matricula.completa === false;
  if (incompleta) {
    conferir.push(
      `Matrícula incompleta${d.matricula.paginas_faltando ? ` (${d.matricula.paginas_faltando})` : ""} — pode haver ônus nas páginas que faltam.`,
    );
  }
  if (!d.matricula.lida) {
    indicadores.push({ chave: "onus", rotulo: "Ônus na matrícula", valor: "matrícula não lida", nivel: "sem_dado" });
    // Sem a matrícula não há sinal verde: penhora e indisponibilidade só
    // aparecem nela.
    alertas.push("Matrícula não foi lida pela IA — confira os ônus antes de seguir.");
  } else {
    const ativos = d.matricula.onus.filter((o) => o.ativo);
    const imped = ativos.filter((o) => ONUS_IMPEDITIVO.has(o.tipo));
    const outros = ativos.filter((o) => !ONUS_IMPEDITIVO.has(o.tipo));
    for (const o of imped) impeditivos.push(`Matrícula com ${ROTULO_ONUS[o.tipo]}${o.descricao ? ` (${o.descricao})` : ""}.`);
    for (const o of outros) {
      alertas.push(
        o.tipo === "alienacao_fiduciaria"
          ? `Imóvel com alienação fiduciária ativa${o.descricao ? ` (${o.descricao})` : ""} — o saldo precisa ser quitado com o crédito; confirmar o saldo devedor.`
          : `Matrícula com ${ROTULO_ONUS[o.tipo]}${o.descricao ? ` (${o.descricao})` : ""} — conferir.`,
      );
    }
    indicadores.push({
      chave: "onus",
      rotulo: "Ônus na matrícula",
      valor: ativos.length
        ? ativos.map((o) => ROTULO_ONUS[o.tipo]).join(", ")
        : incompleta
          ? "matrícula incompleta"
          : "nenhum ativo",
      nivel: imped.length ? "impeditivo" : outros.length ? "alerta" : incompleta ? "sem_dado" : "ok",
    });
    // Matrícula antiga ou de simples conferência serve para começar (owner,
    // 24/12/2026): só lembra que o banco pede a atualizada depois.
    const certidao = parseData(d.matricula.data_certidao);
    const dias = certidao ? Math.floor((hoje.getTime() - certidao.getTime()) / 86_400_000) : null;
    if (dias == null || dias > CERTIDAO_ATUAL_DIAS) {
      observacoes.push(
        `Matrícula ${certidao ? `emitida em ${certidao.toLocaleDateString("pt-BR")}` : "sem data de emissão"}: serve para a análise; o banco vai pedir a certidão atualizada antes da contratação.`,
      );
    }
    // Compra recente: não é impeditivo (owner) — só informa.
    const aquisicao = parseData(d.matricula.data_aquisicao);
    if (aquisicao) {
      const meses = (hoje.getFullYear() - aquisicao.getFullYear()) * 12 + (hoje.getMonth() - aquisicao.getMonth());
      if (meses >= 0 && meses < COMPRA_RECENTE_MESES) {
        observacoes.push(`Imóvel adquirido há ${meses} mês(es) (registro em ${aquisicao.toLocaleDateString("pt-BR")}).`);
      }
    }
  }

  // 2. Proprietário do imóvel × titular/cônjuge
  if (d.matricula.lida && d.matricula.proprietarios.length) {
    const nomes = [e.lead.nome, d.titular.nome, e.lead.conjugeNome ?? "", d.conjuge.nome].filter(Boolean);
    const terceiros = d.matricula.proprietarios.filter((p) => !nomes.some((n) => mesmoNome(n, p.nome)));
    const pj = d.matricula.proprietarios.some((p) => p.documento.replace(/\W/g, "").length === 14);
    if (terceiros.length) {
      alertas.push(
        `Imóvel em nome de ${terceiros.map((t) => t.nome).join(", ")}${pj ? " (empresa)" : ""} — precisa assinar como garantidor.`,
      );
    }
    indicadores.push({
      chave: "proprietario",
      rotulo: "Proprietário(s)",
      valor: d.matricula.proprietarios.map((p) => p.nome).join(", "),
      nivel: terceiros.length ? "alerta" : "ok",
    });
  }

  // 3. LTV (valor informado) e valor venal
  const credito = e.lead.valorCredito ?? 0;
  const imovel = e.lead.valorImovel ?? 0;
  if (credito > 0 && imovel > 0) {
    const ltv = credito / imovel;
    const nivel: Nivel = ltv > LTV_MAX ? "impeditivo" : "ok";
    if (nivel === "impeditivo") impeditivos.push(`LTV de ${pctTxt(ltv)} acima de ${pctTxt(LTV_MAX)}.`);
    indicadores.push({ chave: "ltv", rotulo: "LTV (valor informado)", valor: pctTxt(ltv), nivel });
    if (d.iptu.lido && d.iptu.valor_venal > 0 && imovel > d.iptu.valor_venal * VENAL_MULTIPLO_ALERTA) {
      alertas.push(
        `Valor informado do imóvel (${brl(imovel)}) é mais de ${VENAL_MULTIPLO_ALERTA}× o venal do IPTU (${brl(d.iptu.valor_venal)}) — a avaliação pode vir menor.`,
      );
    }
  } else {
    conferir.push("Sem valor do crédito ou do imóvel — LTV não calculado.");
  }

  // 4. Idade (fim do contrato até 80 anos)
  const nascimento = parseData(d.titular.data_nascimento) ?? parseData(e.lead.nascimentoBureau);
  let prazoConsiderado = e.prazoPadraoMeses;
  if (!nascimento) {
    indicadores.push({ chave: "idade", rotulo: "Idade", valor: "não encontrada", nivel: "sem_dado" });
    conferir.push("Data de nascimento não encontrada — conferir o prazo máximo pela idade.");
  } else {
    const idade = idadeEm(nascimento, hoje);
    const prazoMax = prazoMaximoPelaIdade(nascimento, hoje);
    prazoConsiderado = Math.min(e.prazoPadraoMeses, prazoMax);
    let nivel: Nivel = "ok";
    let nota: string | undefined;
    if (prazoMax < e.prazoMinimoMeses) {
      nivel = "impeditivo";
      impeditivos.push(`Cliente com ${idade} anos — não há prazo que termine antes dos ${IDADE_MAXIMA_FIM_CONTRATO}.`);
    } else if (prazoMax < e.prazoPadraoMeses) {
      nivel = "alerta";
      nota = `prazo limitado a ${prazoMax} meses`;
      alertas.push(`Cliente com ${idade} anos — prazo máximo de ${prazoMax} meses (contrato até os ${IDADE_MAXIMA_FIM_CONTRATO}).`);
    }
    indicadores.push({ chave: "idade", rotulo: "Idade do titular", valor: `${idade} anos`, nivel, nota });
  }

  // 4b. Cônjuge/companheiro nos documentos com cadastro sem união
  const citado = d.companheiro_ou_conjuge_citado?.trim();
  if (citado && !/casad|uni[aã]o/i.test(e.lead.estadoCivil ?? "")) {
    alertas.push(
      `Documentos citam cônjuge/companheiro(a) (${citado}), mas o cadastro não indica casamento ou união estável — confirmar (assinatura e documentos podem ser necessários).`,
    );
  }

  // 5. Renda comprovada × declarada e comprometimento
  const irregular = rendaIrregular(e.lead.ocupacao, e.lead.tipoPessoa);
  const irAnual = d.ir_titular.lido ? d.ir_titular.renda_tributavel_anual + d.ir_titular.rendimentos_isentos_anual : 0;
  if (d.ir_titular.lido && irAnual < IR_SEM_RENDA_ANUAL) {
    alertas.push(`IR sem renda declarada relevante (${brl(irAnual)} no ano).`);
  }
  const pontuais = (d.extratos_titular.entradas_pontuais ?? []).filter((p) => p.valor > 0);
  if (pontuais.length) {
    const lista = pontuais.map((p) => `${brl(p.valor)}${p.descricao ? ` (${p.descricao})` : ""}`).join(", ");
    const meses = d.extratos_titular.meses || 3;
    const comPontuais = mediaRecorrente(d) + pontuais.reduce((s, p) => s + p.valor, 0) / meses;
    conferir.push(
      irregular
        ? `Entradas pontuais não contadas: ${lista}. Como a renda é irregular (empresário/autônomo), confirmar se são renda (faturamento, lucros) — com elas a média do período seria ${brl(comPontuais)}/mês.`
        : `Entradas pontuais não contadas como renda: ${lista}.`,
    );
  }
  const comConjuge = e.lead.conjugeCompoeRenda === true;
  const renda = rendaComprovadaMensal(d, comConjuge);
  if (renda <= 0) {
    indicadores.push({ chave: "renda", rotulo: "Renda comprovada", valor: "não lida", nivel: "sem_dado" });
    conferir.push("Renda não comprovada pelos documentos lidos (IR/extratos) — comprometimento não calculado.");
  } else {
    const declarada = e.lead.rendaDeclaradaMensal ?? 0;
    const baixa = declarada > 0 && renda < declarada * COMPROVADA_MIN_RATIO;
    if (baixa) {
      alertas.push(`Renda comprovada (${brl(renda)}/mês) bem abaixo da declarada (${brl(declarada)}/mês).`);
    }
    indicadores.push({
      chave: "renda",
      rotulo: `Renda comprovada${comConjuge ? " (com cônjuge)" : ""}`,
      valor: `${brl(renda)}/mês`,
      nivel: baixa ? "alerta" : "ok",
      nota: [
        irregular ? `pelo ano: ${brl(renda * 12)}` : null,
        declarada > 0 ? `declarada: ${brl(declarada)}/mês` : null,
      ]
        .filter(Boolean)
        .join(" · ") || undefined,
    });

    const parcela = prazoConsiderado >= e.prazoMinimoMeses ? e.parcela(prazoConsiderado) : null;
    if (parcela) {
      const comp = parcela.min / renda;
      let nivel: Nivel = "ok";
      if (comp > COMPROMETIMENTO_TETO) {
        nivel = "alerta";
        const flex: string[] = [];
        if (/empres/i.test(e.lead.ocupacao ?? "") || e.lead.tipoPessoa === "Pessoa Jurídica") flex.push("empresário");
        if (imovel >= ALTO_PADRAO_IMOVEL_REAIS) flex.push("imóvel de alto padrão");
        if (credito >= VALOR_ALTO_CREDITO_REAIS) flex.push("valor alto");
        alertas.push(
          comp > 1
            ? `Parcela estimada (a partir de ${brl(parcela.min)}) é MAIOR que a renda comprovada (${brl(renda)}/mês) — ${pctTxt(comp)} de comprometimento.`
            : `Parcela estimada (${brl(parcela.min)} a ${brl(parcela.max)} em ${prazoConsiderado} meses) compromete ${pctTxt(comp)} da renda — acima do teto de 30%${flex.length ? `; há espaço pra flexibilidade (${flex.join(", ")})` : ""}.`,
        );
      }
      indicadores.push({
        chave: "comprometimento",
        rotulo: `Comprometimento (${prazoConsiderado} meses)`,
        valor: pctTxt(comp),
        nivel,
        nota: `parcela de ${brl(parcela.min)} a ${brl(parcela.max)}`,
      });
    }
  }

  // 6. Extratos: sinais de aperto
  if (d.extratos_titular.lidos && d.extratos_titular.sinais_aperto.length) {
    alertas.push(`Extratos: ${d.extratos_titular.sinais_aperto.join("; ")}.`);
  }

  // 7. Score
  if (e.score != null) {
    const baixo = e.score < SCORE_MINIMO_REUNIAO;
    if (baixo) alertas.push(`Score ${e.score} abaixo de ${SCORE_MINIMO_REUNIAO}.`);
    indicadores.push({ chave: "score", rotulo: "Score (QUOD)", valor: String(e.score), nivel: baixo ? "alerta" : "ok" });
  }

  // 8. Inconsistências entre documentos: só as importantes são alerta.
  for (const i of d.inconsistencias) {
    if (typeof i === "string") alertas.push(i);
    else if (i.importante) alertas.push(i.texto);
    else observacoes.push(i.texto);
  }

  const semaforo: Semaforo = impeditivos.length
    ? "vermelho"
    : alertas.length || incompleta
      ? "amarelo"
      : "verde";
  return { semaforo, indicadores, impeditivos, alertas, conferir, observacoes };
}
