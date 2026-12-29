// Página de documentos do cliente: transforma a lista única
// (src/lib/documentos/lista.ts) em blocos prontos para a tela, com a situação
// de cada item. Puro e testável: não toca em banco nem em rede.

import { mascararCelular, mascararEmail } from "@/lib/documentos/contato";
import type { StatusItem } from "@/lib/documentos/essenciais";
import {
  CHAVE_OUTROS,
  listaDocumentos,
  MAX_ARQUIVOS_DE_UMA_VEZ,
  MAX_ARQUIVOS_POR_ITEM,
  normEstadoCivil,
  normOcupacao,
  valePara,
  type ItemLista,
  type PerfilDocs,
} from "@/lib/documentos/lista";

export type ItemPagina = {
  key: string;
  rotulo: string;
  descricao: string;
  maxArquivos: number;
  /** Chaves cujos arquivos aparecem neste item (a dele e as equivalentes). */
  chaves: string[];
  /** A conferência já deu este item como recebido. */
  ok: boolean;
  /** Recado sobre o que já chegou ("não deu para ler…"). */
  aviso: string | null;
  /** O cliente disse que não tem (hoje só "não declaro Imposto de Renda"). */
  dispensado: boolean;
  podeDispensar: boolean;
  /** Não é arquivo: telefone e e-mail do cônjuge, já mascarados (null = falta). */
  contato?: { telefone: string | null; email: string | null; sossego: string };
};

export type GrupoPagina = { titulo: string | null; itens: ItemPagina[] };

export type BlocoPagina = {
  id: "inicial" | "depois" | "ajuda" | "fotos" | "outros";
  titulo: string;
  descricao: string;
  grupos: GrupoPagina[];
};

const FOTOS = "fotos_imovel";

/** O que dizer ao cliente quando chegou algo, mas não basta. */
export function avisoAoCliente(pendencia: string | null | undefined): string | null {
  if (!pendencia) return null;
  if (/ler o arquivo/.test(pendencia)) {
    return "Não conseguimos ler este arquivo. Se puder, mande de novo, com boa luz e a folha inteira aparecendo.";
  }
  if (/tem senha/.test(pendencia)) {
    return "Este arquivo está protegido por senha. Se puder, mande uma cópia sem a senha, ou uma foto de cada página.";
  }
  const trocado = /^parece ser outro documento: (.+)$/.exec(pendencia)?.[1];
  if (trocado) {
    return `O arquivo que chegou aqui parece ser ${trocado}. Se foi engano, é só mandar o certo. Se está certo, pode deixar assim, que o consultor confere.`;
  }
  const pessoa = /^parece estar em nome de (.+)$/.exec(pendencia)?.[1];
  if (pessoa) {
    return `O arquivo que chegou aqui está em nome de ${pessoa}. Se foi engano, é só mandar o certo. Se está certo, pode deixar assim, que o consultor confere.`;
  }
  if (/recibo de entrega/.test(pendencia)) {
    return "Recebemos a declaração. Falta o recibo de entrega, que sai junto dela no programa ou no site da Receita.";
  }
  if (/declara[çc][ãa]o completa/.test(pendencia)) {
    return "Recebemos o recibo. Falta a declaração completa.";
  }
  if (/^parece que falta/.test(pendencia)) {
    return `${pendencia[0]!.toUpperCase()}${pendencia.slice(1)}. Se tiver o restante, mande também.`;
  }
  return null;
}

/** Subtítulos do primeiro bloco, na ordem da página. */
const ASSUNTO: { titulo: string; categorias: ItemLista["categoria"][] }[] = [
  { titulo: "Sobre você", categorias: ["titular", "estado_civil"] },
  { titulo: "Sobre a sua renda", categorias: ["renda"] },
  { titulo: "Sobre o seu cônjuge", categorias: ["conjuge"] },
  { titulo: "Sobre o imóvel", categorias: ["imovel"] },
];

/**
 * Blocos da página. `situacao` = conferência da lista inicial
 * (essenciais.ts), de onde saem os avisos e o "não declaro".
 */
export function montarPagina(
  perfil: PerfilDocs,
  situacao: Pick<StatusItem, "key" | "ok" | "pendencia">[],
  dispensados: ReadonlySet<string> = new Set(),
): BlocoPagina[] {
  const porChave = new Map(situacao.map((s) => [s.key, s]));
  const paraTela = (i: ItemLista): ItemPagina => {
    const s = porChave.get(i.key);
    return {
      key: i.key,
      rotulo: i.rotulo,
      descricao: i.descricao,
      maxArquivos: i.maxArquivos ?? MAX_ARQUIVOS_POR_ITEM,
      chaves: [i.key, ...(i.aceita ?? [])],
      ok: s?.ok ?? false,
      aviso: avisoAoCliente(s?.pendencia),
      dispensado: dispensados.has(i.key),
      podeDispensar: i.key === "irpf" || i.key === "conjuge_irpf",
      ...(i.dado
        ? { contato: { telefone: mascararCelular(perfil.conjugeWhatsapp), email: mascararEmail(perfil.conjugeEmail), sossego: i.sossego ?? "" } }
        : {}),
    };
  };
  const lista = listaDocumentos(perfil);
  const daFase = (fase: ItemLista["fase"]) => lista.filter((i) => i.fase === fase && i.key !== FOTOS);

  const inicial = daFase("inicial");
  const blocos: BlocoPagina[] = [
    {
      id: "inicial",
      titulo: "Para começar",
      descricao: "Com estes documentos a análise da sua solicitação já começa.",
      grupos: ASSUNTO.map((a) => ({
        titulo: a.titulo,
        itens: inicial.filter((i) => a.categorias.includes(i.categoria)).map(paraTela),
      })).filter((g) => g.itens.length),
    },
    {
      id: "depois",
      titulo: "Pode ficar para depois",
      descricao:
        "Em algum momento vamos precisar destes. Se não tiver à mão, ou preferir conversar antes com o consultor, mande depois.",
      grupos: [{ titulo: null, itens: daFase("depois").map(paraTela) }],
    },
    {
      id: "ajuda",
      titulo: "Facilitam a análise",
      descricao: "São opcionais. Ajudam bastante e, em alguns casos, o banco pede mais à frente.",
      grupos: [{ titulo: null, itens: daFase("ajuda").map(paraTela) }],
    },
    {
      id: "fotos",
      titulo: "Fotos do imóvel",
      descricao: "São opcionais, mas complementam a solicitação e ajudam na avaliação.",
      grupos: [
        {
          titulo: null,
          itens: lista
            .filter((i) => i.key === FOTOS)
            // O bloco já se chama "Fotos do imóvel".
            .map((i) => ({
              ...paraTela(i),
              rotulo: `Até ${i.maxArquivos} fotos`,
              descricao: "Fachada, sala, quartos, cozinha e a rua, do jeito que estiverem.",
            })),
        },
      ],
    },
    {
      id: "outros",
      titulo: "Outros documentos",
      descricao: "Algo que o consultor pediu ou que você acha importante mostrar.",
      grupos: [
        {
          titulo: null,
          itens: [
            {
              key: CHAVE_OUTROS,
              rotulo: "Outro documento",
              descricao: "Pode mandar mais de um arquivo.",
              maxArquivos: MAX_ARQUIVOS_DE_UMA_VEZ,
              chaves: [CHAVE_OUTROS],
              ok: false,
              aviso: null,
              dispensado: false,
              podeDispensar: false,
            },
          ],
        },
      ],
    },
  ];
  return blocos.filter((b) => b.grupos.some((g) => g.itens.length));
}

/** Categoria e nome gravados com o arquivo (o navegador só manda a chave). */
export function dadosDoItem(perfil: PerfilDocs, key: string): { categoria: string; rotulo: string; max: number } {
  const item = listaDocumentos(perfil).find((i) => i.key === key) ?? null;
  if (item) return { categoria: item.categoria, rotulo: item.rotulo, max: item.maxArquivos ?? MAX_ARQUIVOS_POR_ITEM };
  const max = key === CHAVE_OUTROS ? MAX_ARQUIVOS_DE_UMA_VEZ : MAX_ARQUIVOS_POR_ITEM;
  return { categoria: "titular", rotulo: "Outro documento", max };
}

/** Item da lista em que um arquivo já guardado aparece; null = "Outros". */
export function itemDoArquivo(perfil: PerfilDocs, tipo: string): string | null {
  return listaDocumentos(perfil).find((i) => valePara(i, tipo))?.key ?? null;
}

// ── Perguntas que acertam a lista ────────────────────────────────────────────

export type CampoPerfil =
  | "estadoCivil"
  | "ocupacao"
  | "conjugeCompoeRenda"
  | "conjugeOcupacao"
  | "imovelTitular";

export type Pergunta = {
  campo: CampoPerfil;
  texto: string;
  ajuda?: string;
  opcoes: { valor: string; rotulo: string }[];
  /** Resposta atual ("" = ainda não sabemos). */
  valor: string;
};

const OCUPACOES = [
  { valor: "Empresário", rotulo: "Tenho empresa" },
  { valor: "CLT", rotulo: "Trabalho com carteira assinada" },
  { valor: "Servidor Público", rotulo: "Sou servidor público" },
  { valor: "Aposentado", rotulo: "Aposentado ou pensionista" },
  { valor: "Autônomo", rotulo: "Autônomo ou profissional liberal" },
];

const OPCOES: Record<CampoPerfil, { valor: string; rotulo: string }[]> = {
  estadoCivil: [
    { valor: "Solteiro(a)", rotulo: "Solteiro(a)" },
    { valor: "Casado(a)", rotulo: "Casado(a)" },
    { valor: "União Estável", rotulo: "União estável" },
    { valor: "Divorciado(a)", rotulo: "Divorciado(a)" },
    { valor: "Viúvo(a)", rotulo: "Viúvo(a)" },
  ],
  ocupacao: OCUPACOES,
  conjugeCompoeRenda: [
    { valor: "sim", rotulo: "Sim" },
    { valor: "nao", rotulo: "Não" },
  ],
  conjugeOcupacao: OCUPACOES,
  imovelTitular: [
    { valor: "proprio", rotulo: "No meu nome ou do meu cônjuge" },
    { valor: "familiar", rotulo: "De um familiar" },
    { valor: "empresa_holding", rotulo: "De uma empresa" },
  ],
};

export function opcaoValida(campo: CampoPerfil, valor: string): boolean {
  return !!OPCOES[campo]?.some((o) => o.valor === valor);
}

/** Resposta em palavras, para a timeline do consultor. */
export function rotuloResposta(campo: CampoPerfil, valor: string): string {
  return OPCOES[campo].find((o) => o.valor === valor)?.rotulo ?? valor;
}

/** Perguntas que se aplicam a este cliente, com o que já sabemos. */
export function perguntasDaLista(p: PerfilDocs): Pergunta[] {
  const civil = normEstadoCivil(p.estadoCivil);
  const ocup = normOcupacao(p.ocupacao);
  const pj = p.tipoPessoa === "Pessoa Jurídica";
  const valorOcupacao = (v: string | null | undefined) => {
    const o = normOcupacao(v);
    return OCUPACOES.find((x) => normOcupacao(x.valor) === o)?.valor ?? "";
  };
  const perguntas: Pergunta[] = [
    {
      campo: "estadoCivil",
      texto: "Qual é o seu estado civil?",
      opcoes: OPCOES.estadoCivil,
      valor: civil === "desconhecido" ? "" : p.estadoCivil!.trim(),
    },
  ];
  if (!pj) {
    perguntas.push({
      campo: "ocupacao",
      texto: "Como você trabalha hoje?",
      opcoes: OPCOES.ocupacao,
      // "Outros" não muda a lista, mas é uma resposta: não perguntar de novo.
      valor: ocup === "desconhecida" ? (p.ocupacao?.trim() ? "outra" : "") : valorOcupacao(p.ocupacao),
    });
  }
  const comConjuge = civil === "casado" || civil === "uniao";
  // Sem cônjuge, a pergunta só aparece se a lista já pede os documentos de quem
  // soma a renda: é o jeito de o cliente corrigir.
  if (comConjuge || p.conjugeCompoeRenda === true) {
    perguntas.push({
      campo: "conjugeCompoeRenda",
      texto: comConjuge
        ? "A renda do seu cônjuge vai entrar na solicitação?"
        : "Outra pessoa vai somar a renda dela à sua na solicitação?",
      ajuda: "Somar a renda dos dois pode aumentar o valor do crédito. É você quem decide.",
      opcoes: OPCOES.conjugeCompoeRenda,
      valor: p.conjugeCompoeRenda == null ? "" : p.conjugeCompoeRenda ? "sim" : "nao",
    });
    if (p.conjugeCompoeRenda) {
      perguntas.push({
        campo: "conjugeOcupacao",
        texto: comConjuge ? "Como o seu cônjuge trabalha hoje?" : "Como essa pessoa trabalha hoje?",
        opcoes: OPCOES.conjugeOcupacao,
        valor:
          normOcupacao(p.conjugeOcupacao) === "desconhecida"
            ? p.conjugeOcupacao?.trim()
              ? "outra"
              : ""
            : valorOcupacao(p.conjugeOcupacao),
      });
    }
  }
  perguntas.push({
    campo: "imovelTitular",
    texto: "O imóvel está no nome de quem?",
    opcoes: OPCOES.imovelTitular,
    valor: p.imovelTitular ?? "",
  });
  return perguntas;
}
