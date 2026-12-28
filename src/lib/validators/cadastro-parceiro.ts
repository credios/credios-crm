import { z } from "zod";

import { UFS } from "@/lib/constants";
import { isValidCnpj, isValidCpf, limparDocumento } from "@/lib/formatters/cpf-cnpj";
import {
  ATIVIDADE_INTERMEDIACAO,
  PARCEIRO_SEGMENTOS,
  type AtividadeIntermediacao,
} from "@/lib/parceiros/constants";

// Dados do cadastro de parceiro: o mesmo conjunto serve à página pública e à
// conversa da Heloísa. Módulo puro (roda no navegador e no servidor): a página
// confere cada etapa com a mesma função que a rota usa.

export type ProdutoCadastro = "CGI" | "CONDOMINIO";
const PRODUTOS: readonly ProdutoCadastro[] = ["CGI", "CONDOMINIO"];

export type DadosCadastro = {
  nome: string;
  email: string;
  /** E.164: +5547999990000 */
  whatsapp: string;
  produtos: ProdutoCadastro[];
  /** Sem pontuação. CNPJ pode ter letras (Receita, jul/2026). */
  documento: string;
  empresa: string | null;
  representanteNome: string | null;
  representanteCpf: string | null;
  atividadeIntermediacao: AtividadeIntermediacao | null;
  segmento: string | null;
  cidade: string | null;
  estado: string | null;
};

export type CampoCadastro = keyof DadosCadastro;
export type ErrosCadastro = Partial<Record<CampoCadastro, string>>;

/** O que chega de fora: tudo texto solto, sem garantia nenhuma. */
export type CadastroBruto = {
  [K in Exclude<CampoCadastro, "produtos">]?: string | null;
} & { produtos?: string[] | null };

/** Uma linha só, sem caractere de controle nem espaço sobrando. */
function texto(v: string | null | undefined): string {
  return (v ?? "")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Nome e sobrenome, sem número de telefone nem endereço de site no lugar. */
function nomeCompleto(v: string): boolean {
  if (/\p{L}{2}\.\p{L}{2}/u.test(v)) return false;
  return v.length <= 160 && /^\p{L}[\p{L}\p{M}'’.\- ]*$/u.test(v) && v.split(" ").filter((p) => /\p{L}/u.test(p)).length >= 2;
}

/** DDD + número, sem o código do país. Null se não parece telefone do Brasil. */
export function telefoneNacional(v: string | null | undefined): string | null {
  let d = (v ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}

/**
 * Chave de busca: DDD + 8 últimos dígitos. Com ou sem o nono dígito, com ou sem
 * o 55, é a mesma pessoa; dois DDDs com o mesmo final não se misturam. É também
 * o formato de `parceiro_conversas.fone`.
 */
export function chaveDoTelefone(v: string | null | undefined): string | null {
  const d = telefoneNacional(v);
  return d ? d.slice(0, 2) + d.slice(-8) : null;
}

/**
 * O WhatsApp ainda manda celular antigo sem o nono dígito (5547 9999-0000).
 * Fixo começa com 2 a 5; de 6 em diante é celular e hoje tem o 9 na frente.
 */
export function comNonoDigito(nacional: string): string {
  return /^\d{2}[6-9]\d{7}$/.test(nacional) ? `${nacional.slice(0, 2)}9${nacional.slice(2)}` : nacional;
}

/** Celular ou fixo do Brasil, com DDD que existe na regra (11 a 99, sem zero). */
function telefoneValido(d: string): boolean {
  return /^[1-9]{2}(9\d{8}|[2-9]\d{7})$/.test(d);
}

/**
 * Confere e normaliza de uma vez. Devolve TODOS os erros, por campo, para a
 * tela marcar cada um; `dados` só vem quando não há nenhum.
 */
export function conferirCadastro(
  v: CadastroBruto,
): { dados: DadosCadastro; erros: null } | { dados: null; erros: ErrosCadastro } {
  const erros: ErrosCadastro = {};

  const produtos = PRODUTOS.filter((p) => v.produtos?.includes(p));
  if (produtos.length === 0) erros.produtos = "Escolha pelo menos um produto.";

  const documento = limparDocumento(v.documento);
  // Letra só existe em CNPJ; sem letra, o tamanho decide.
  const pj = documento.length > 11 || /[A-Z]/.test(documento);
  if (!documento) erros.documento = "Informe o CNPJ ou o CPF.";
  else if (pj && !isValidCnpj(documento)) erros.documento = "Confira o CNPJ. Os números não batem.";
  else if (!pj && !isValidCpf(documento)) erros.documento = "Confira o CPF. Os números não batem.";

  const empresa = pj ? texto(v.empresa) : "";
  const representanteNome = pj ? texto(v.representanteNome) : "";
  const representanteCpf = pj ? limparDocumento(v.representanteCpf) : "";
  if (pj) {
    if (empresa.length < 2) erros.empresa = "Informe a razão social da empresa.";
    else if (empresa.length > 160) erros.empresa = "A razão social ficou longa demais. Use até 160 letras.";
    if (!nomeCompleto(representanteNome)) {
      erros.representanteNome = "Informe o nome e o sobrenome de quem assina pela empresa.";
    }
    if (!isValidCpf(representanteCpf) || representanteCpf.length !== 11) {
      erros.representanteCpf = representanteCpf
        ? "Confira o CPF de quem assina. Os números não batem."
        : "Informe o CPF de quem assina pela empresa.";
    }
  }

  // Na empresa, a pessoa de contato é quem assina, a não ser que venha outra.
  const nome = texto(v.nome) || representanteNome;
  if (!nomeCompleto(nome) && !(pj && erros.representanteNome)) {
    erros.nome = "Informe o seu nome e sobrenome.";
  }

  const email = texto(v.email).toLowerCase();
  if (!email) erros.email = "Informe o seu e-mail.";
  else if (email.length > 160 || !z.email().safeParse(email).success) {
    erros.email = "Confira o e-mail. Exemplo: nome@empresa.com.br";
  }

  const telefone = telefoneNacional(v.whatsapp);
  if (!telefone || !telefoneValido(telefone)) {
    erros.whatsapp = "Informe o WhatsApp com DDD. Exemplo: (47) 99999-0000";
  }

  const atividade = ATIVIDADE_INTERMEDIACAO.find((a) => a === v.atividadeIntermediacao) ?? null;

  const segmento = texto(v.segmento) || null;
  if (segmento && !(PARCEIRO_SEGMENTOS as readonly string[]).includes(segmento)) {
    erros.segmento = "Escolha uma área da lista.";
  }
  const cidade = texto(v.cidade) || null;
  if (cidade && cidade.length > 120) erros.cidade = "O nome da cidade ficou longo demais.";
  const estado = texto(v.estado).toUpperCase() || null;
  if (estado && !(UFS as readonly string[]).includes(estado)) erros.estado = "Escolha a UF da lista.";

  if (Object.keys(erros).length > 0) return { dados: null, erros };
  return {
    erros: null,
    dados: {
      nome,
      email,
      whatsapp: `+55${comNonoDigito(telefone!)}`,
      produtos,
      documento,
      empresa: empresa || null,
      representanteNome: representanteNome || null,
      representanteCpf: representanteCpf || null,
      atividadeIntermediacao: pj ? atividade : null,
      segmento,
      cidade,
      estado,
    },
  };
}

const solto = z
  .string({ error: "Confira este campo." })
  .max(500, "Este texto ficou longo demais.")
  .nullish();

/** O mesmo que `conferirCadastro`, no formato que as rotas usam. */
export const cadastroParceiroSchema = z
  .object({
    nome: solto,
    email: solto,
    whatsapp: solto,
    produtos: z
      .array(z.string().max(40), { error: "Escolha pelo menos um produto." })
      .max(10, "Escolha pelo menos um produto.")
      .nullish(),
    documento: solto,
    empresa: solto,
    representanteNome: solto,
    representanteCpf: solto,
    atividadeIntermediacao: solto,
    segmento: solto,
    cidade: solto,
    estado: solto,
  })
  .transform((v, ctx): DadosCadastro => {
    const { dados, erros } = conferirCadastro(v);
    if (dados) return dados;
    for (const [campo, message] of Object.entries(erros)) {
      ctx.addIssue({ code: "custom", path: [campo], message });
    }
    return z.NEVER;
  });

/** Tamanho legível do documento, para rótulos: 14 posições é CNPJ. */
export function ehCnpj(documento: string | null | undefined): boolean {
  return limparDocumento(documento).length === 14;
}
