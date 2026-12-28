// O que uma mensagem quer dizer, em campos. A IA preenche pelo esquema abaixo;
// se ela falhar, `lerPorRegra` lê o básico (escolha, sim ou não, documento e
// e-mail) para a conversa andar. Tudo aqui é sugestão: quem confere, calcula e
// decide é o núcleo. Puro.

import {
  ATIVIDADE_INTERMEDIACAO,
  PARCEIRO_SEGMENTOS,
  type AtividadeIntermediacao,
  type ParceiroSegmento,
} from "@/lib/parceiros/constants";

import { NOMES_DOS_ASSUNTOS, type Assuntos } from "./base";
import { documentosNoTexto, emailsNoTexto } from "./campos";
import { semAcento } from "./intencao";
import type { CampoColeta, Produto } from "./tipos";

export const PEDIDOS = [
  "falar_com_pessoa",
  "negociar_percentual",
  "reclamacao",
  "juridico_ou_imposto",
  "novo_acesso",
  "dados_de_cliente",
  "alterar_cadastro",
  "credito_proprio",
  "sem_interesse",
  "continuar_depois",
] as const;
export type Pedido = (typeof PEDIDOS)[number];

const CAMPOS_TEXTO = [
  "documento",
  "empresa",
  "representanteNome",
  "representanteCpf",
  "nome",
  "email",
  "cidade",
  "estado",
] as const;
export type CampoTexto = (typeof CAMPOS_TEXTO)[number];

export type Leitura = {
  /** Produtos com que quer trabalhar (não os que só citou numa dúvida). */
  produtos: Produto[];
  canal: "aqui" | "link" | null;
  confirmacao: "sim" | "nao" | null;
  campos: Partial<Record<CampoTexto, string>>;
  atividade: AtividadeIntermediacao | null;
  segmento: ParceiroSegmento | null;
  /** Não quer ou não sabe informar o que foi perguntado. */
  naoInforma: boolean;
  pedidos: Pedido[];
  assuntos: Assuntos[];
  /** De qual produto é a conta que a pessoa pediu. */
  produtoDaConta: Produto | null;
  /** Perguntou algo que a base não responde. */
  duvidaFora: boolean;
  /** Só cumprimento, agradecimento ou conversa. */
  social: boolean;
  resposta: string;
};

export const LEITURA_VAZIA: Leitura = {
  produtos: [],
  canal: null,
  confirmacao: null,
  campos: {},
  atividade: null,
  segmento: null,
  naoInforma: false,
  pedidos: [],
  assuntos: [],
  produtoDaConta: null,
  duvidaFora: false,
  social: false,
  resposta: "",
};

// ── Esquema da saída estruturada ────────────────────────────────────────────
// Sem null: a API limita as uniões, e "" ou "nao_informado" dizem o mesmo.

const texto = { type: "string" } as const;
const sn = { type: "boolean" } as const;
const lista = (valores: readonly string[]) => ({ type: "array", items: { type: "string", enum: [...valores] } }) as const;
const um = (valores: readonly string[]) => ({ type: "string", enum: ["nao_informado", ...valores] }) as const;

const PROPRIEDADES = {
  produtos: lista(["CGI", "CONDOMINIO"]),
  canal: um(["aqui", "link"]),
  confirmacao: um(["sim", "nao"]),
  documento: texto,
  empresa: texto,
  representante_nome: texto,
  representante_cpf: texto,
  nome: texto,
  email: texto,
  cidade: texto,
  estado: texto,
  atividade_intermediacao: um(ATIVIDADE_INTERMEDIACAO),
  area_de_atuacao: um(PARCEIRO_SEGMENTOS),
  nao_quer_informar: sn,
  pedidos: lista(PEDIDOS),
  assuntos: lista(NOMES_DOS_ASSUNTOS),
  produto_da_conta: um(["CGI", "CONDOMINIO"]),
  duvida_fora_da_base: sn,
  so_conversa: sn,
  resposta: texto,
};

export const LEITURA_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: Object.keys(PROPRIEDADES),
  properties: PROPRIEDADES,
};

// ── Normalização: campo estranho = não informado, nunca lança por ele ───────

function deLista<T extends string>(v: unknown, aceitos: readonly T[]): T[] {
  return Array.isArray(v) ? aceitos.filter((a) => (v as unknown[]).includes(a)) : [];
}
function deUm<T extends string>(v: unknown, aceitos: readonly T[]): T | null {
  return aceitos.find((a) => a === v) ?? null;
}
function deTexto(v: unknown, max = 200): string {
  if (typeof v !== "string") return "";
  const t = v.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\ufeff]/g, " ").trim();
  return /^(nao[_ ]informado|null|undefined|n\/a)$/i.test(t) ? "" : t.slice(0, max);
}

const NOME_NO_ESQUEMA: Record<CampoTexto, string> = {
  documento: "documento",
  empresa: "empresa",
  representanteNome: "representante_nome",
  representanteCpf: "representante_cpf",
  nome: "nome",
  email: "email",
  cidade: "cidade",
  estado: "estado",
};

/** Lança só se não houver objeto nenhum na resposta. */
export function normalizarLeitura(bruto: string): Leitura {
  const inicio = bruto.indexOf("{");
  const fim = bruto.lastIndexOf("}");
  if (inicio < 0 || fim <= inicio) throw new Error("heloisa-parceiros: resposta sem objeto");
  const o = JSON.parse(bruto.slice(inicio, fim + 1)) as Record<string, unknown>;

  const campos: Leitura["campos"] = {};
  for (const c of CAMPOS_TEXTO) {
    const v = deTexto(o[NOME_NO_ESQUEMA[c]]);
    if (v) campos[c] = v;
  }
  return {
    produtos: deLista(o.produtos, ["CGI", "CONDOMINIO"] as const),
    canal: deUm(o.canal, ["aqui", "link"] as const),
    confirmacao: deUm(o.confirmacao, ["sim", "nao"] as const),
    campos,
    atividade: deUm(o.atividade_intermediacao, ATIVIDADE_INTERMEDIACAO),
    segmento: deUm(o.area_de_atuacao, PARCEIRO_SEGMENTOS),
    naoInforma: o.nao_quer_informar === true,
    pedidos: deLista(o.pedidos, PEDIDOS),
    assuntos: deLista(o.assuntos, NOMES_DOS_ASSUNTOS),
    produtoDaConta: deUm(o.produto_da_conta, ["CGI", "CONDOMINIO"] as const),
    duvidaFora: o.duvida_fora_da_base === true,
    social: o.so_conversa === true,
    resposta: deTexto(o.resposta, 1_500),
  };
}

// ── Leitura por regra ───────────────────────────────────────────────────────

const RE_PESSOA =
  /\b(falar|conversar|atendimento) com (uma? |o |a |algum |alguma )?(pessoa|alguem|humano|atendente|gabriel|responsavel|consultora?|equipe)\b|\batendente\b|\bpessoa de verdade\b/;
const RE_ACESSO =
  /\b(esqueci|perdi|nao (lembro|sei|recebi|chegou|consigo)|redefinir|recuperar|trocar|reenvi|manda[r]? de novo)\b[^.!?]{0,40}\b(senha|acesso|link|convite|e-?mail|entrar|portal|login)\b/;

/**
 * O que dá para entender sem IA. `perguntado` diz a que um "sim" ou um nome
 * solto responde. Nada reconhecido = leitura vazia, e o núcleo repete a
 * pergunta da etapa.
 */
export function lerPorRegra(
  mensagem: string,
  perguntado: CampoColeta | "produto" | "canal" | "confirmacao" | null,
): Leitura {
  const t = semAcento(mensagem);
  const limpo = t.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const l: Leitura = { ...LEITURA_VAZIA, campos: {}, pedidos: [], produtos: [], assuntos: [] };

  if (RE_PESSOA.test(t)) l.pedidos.push("falar_com_pessoa");
  if (RE_ACESSO.test(t)) l.pedidos.push("novo_acesso");
  if (/\b(mais tarde|depois eu|agora nao|outra hora|amanha)\b/.test(t)) l.pedidos.push("continuar_depois");

  const imovel = /\b(imove(l|is)|cgi|home equity|garantia)\b/.test(t);
  const condominio = /\bcondominios?\b/.test(t);
  if (perguntado === "produto" || perguntado === "canal") {
    if (/\b(os dois|as duas|ambos|dois|tudo)\b/.test(t) || (imovel && condominio)) l.produtos = ["CGI", "CONDOMINIO"];
    else if (condominio) l.produtos = ["CONDOMINIO"];
    else if (imovel) l.produtos = ["CGI"];
  }
  if (perguntado === "canal") {
    if (/\b(link|portal|site|preencher)\b/.test(t)) l.canal = "link";
    else if (/\b(aqui|agora|whats|whatsapp|mensagem|por aqui)\b/.test(t)) l.canal = "aqui";
  }

  const sim = /^(sim|isso|isso mesmo|certo|correto|confirmo|confirmado|ok|okay|pode|pode sim|esta certo|ta certo|tudo certo|esta tudo certo|perfeito|exato|sim esta certo|sim tudo certo)\b/.test(limpo);
  const nao = /^(nao|errado|incorreto|esta errado|ta errado)\b/.test(limpo);
  if (perguntado === "confirmacao" && limpo.length <= 40) l.confirmacao = nao ? "nao" : sim ? "sim" : null;
  if (perguntado === "atividade") {
    if (/\bnao (sei|tenho certeza|faco ideia)\b/.test(t)) l.atividade = "nao_sei";
    else if (nao || /\b(ainda nao|nao tem)\b/.test(t)) l.atividade = "nao";
    else if (sim || /\btem\b/.test(t)) l.atividade = "sim";
  }

  const [achado1, outro] = documentosNoTexto(mensagem);
  // Perguntamos o documento e veio um número do tamanho certo: vale mesmo sem
  // conferir, para a pessoa saber que há um erro de digitação.
  const digitos = mensagem.replace(/\D/g, "");
  const doc =
    achado1 ??
    (perguntado === "documento" && (digitos.length === 11 || digitos.length === 14) ? digitos : undefined);
  if (doc) l.campos.documento = doc;
  if (outro) l.campos.representanteCpf = outro;
  const email = emailsNoTexto(mensagem)[0];
  if (email) l.campos.email = email;
  // Resposta curta ao que foi perguntado, sem número nem pergunta.
  const curta = mensagem.trim();
  const livre = curta.length <= 80 && !curta.includes("?") && !doc && !email && l.pedidos.length === 0;
  if (livre) {
    if (perguntado === "nome" && !/\d/.test(curta)) l.campos.nome = curta;
    if (perguntado === "empresa") l.campos.empresa = curta;
    if (perguntado === "representante" && !/\d/.test(curta)) l.campos.representanteNome = curta;
  }
  if (perguntado === "cidade") {
    const m = curta.match(/^([\p{L}'’.\- ]{3,60}?)\s*[,/-]\s*([\p{L} ]{2,30})$/u);
    if (m) {
      l.campos.cidade = m[1]!.trim();
      l.campos.estado = m[2]!.trim();
    }
  }
  if (perguntado === "segmento") {
    const achado = (
      [
        ["corretor", /\bcorretora?\b/],
        ["imobiliaria", /\bimobiliari[ao]\b/],
        ["contador", /\bconta(dora?|bil|bilidade)\b/],
        ["advogado", /\badvogad[oa]\b/],
        ["assessor", /\bassessora?\b/],
        ["correspondente", /\bcorrespondente\b/],
        ["administradora", /\badministradora\b/],
        ["sindico", /\bsindic[oa]\b/],
      ] as const
    ).find(([, re]) => re.test(t));
    if (achado) l.segmento = achado[0];
  }
  return l;
}

/** Junta o documento e o e-mail achados por regra ao que a IA não trouxe. */
export function completarLeitura(l: Leitura, mensagem: string): Leitura {
  const campos = { ...l.campos };
  if (!campos.email) {
    const e = emailsNoTexto(mensagem)[0];
    if (e) campos.email = e;
  }
  if (!campos.documento && !campos.representanteCpf) {
    const [doc, outro] = documentosNoTexto(mensagem);
    if (doc) campos.documento = doc;
    if (outro) campos.representanteCpf = outro;
  }
  return { ...l, campos };
}

/** Nada aproveitável: conta como falha de entendimento. */
export function leituraVazia(l: Leitura): boolean {
  return (
    !l.produtos.length &&
    !l.canal &&
    !l.confirmacao &&
    !Object.keys(l.campos).length &&
    !l.atividade &&
    !l.segmento &&
    !l.naoInforma &&
    !l.pedidos.length &&
    !l.assuntos.length &&
    !l.duvidaFora &&
    !l.social
  );
}
