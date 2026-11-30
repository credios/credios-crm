/**
 * Texto de gente para os eventos de sistema da timeline do lead.
 *
 * As rotas gravam em `interacoes.conteudo` frases com chave interna e UUID
 * ("Status alterado de novo para aguardando_resposta", "Lead atribuído (de pool
 * para 697810d6-…)", "Lead criado via webhook (pool_default)"). Há regras que
 * dependem desse texto gravado (`lib/leads/contato-consultor.ts` compara o
 * prefixo "Lead criado manualmente"), então o banco não muda: a tradução é feita
 * só na exibição, por esta função pura.
 */

export type RotulosTimeline = {
  /** Chave do status → nome mostrado (vem da configuração do admin). */
  status: Record<string, string>;
  /** UUID do usuário → nome. */
  usuarios: Record<string, string>;
};

type InteracaoTexto = {
  tipo: string;
  conteudo: string | null;
};

/** Tipos cujo texto é gerado pelo sistema (o resto é texto digitado por gente). */
const TIPOS_DE_SISTEMA = new Set([
  "mudanca_status",
  "mudanca_atribuicao",
  "evento_sistema",
]);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function rotuloStatus(chave: string, r: RotulosTimeline): string {
  const achado = r.status[chave];
  if (achado) return achado;
  // Chave desconhecida: "aguardando_resposta" → "Aguardando resposta".
  const legivel = chave.replace(/_/g, " ").trim();
  return legivel.charAt(0).toUpperCase() + legivel.slice(1);
}

function nomeUsuario(id: string, r: RotulosTimeline): string | null {
  return r.usuarios[id] ?? null;
}

/** Troca chaves de status com sublinhado e UUIDs conhecidos dentro de um texto. */
function limparResidual(texto: string, r: RotulosTimeline): string {
  let saida = texto.replace(UUID, (id) => nomeUsuario(id, r) ?? "outro usuário");
  // Só chaves com sublinhado: "novo" ou "perdido" já são português, e trocá-las
  // dentro de texto corrido mexeria em frase comum.
  for (const chave of Object.keys(r.status)) {
    if (!chave.includes("_")) continue;
    saida = saida.replace(new RegExp(`\\b${chave}\\b`, "g"), r.status[chave]!);
  }
  return saida;
}

/**
 * Devolve o texto a mostrar. Para tipos que não são de sistema, ou frases que
 * não reconhece, devolve o conteúdo como está (só sem UUID e sem chave interna).
 */
export function textoDaInteracao(
  interacao: InteracaoTexto,
  rotulos: RotulosTimeline,
): string | null {
  const bruto = interacao.conteudo;
  if (!bruto) return null;
  if (!TIPOS_DE_SISTEMA.has(interacao.tipo)) return bruto;

  let m: RegExpMatchArray | null;

  // Status alterado de X para Y (resto opcional entre parênteses)
  m = bruto.match(/^Status alterado de (\S+) para (\S+)([\s\S]*)$/);
  if (m) {
    const resto = m[3]?.trim();
    return `Status: ${rotuloStatus(m[1]!, rotulos)} → ${rotuloStatus(m[2]!, rotulos)}${
      resto ? ` ${limparResidual(resto, rotulos)}` : ""
    }`;
  }

  // Lead atribuído (de pool|UUID para UUID)
  m = bruto.match(/^Lead atribuído \(de (\S+) para (\S+)\)$/);
  if (m) {
    const de = m[1]!;
    const para = nomeUsuario(m[2]!, rotulos) ?? "outro consultor";
    if (de === "pool") return `Atribuído a ${para} (estava sem dono)`;
    const antes = nomeUsuario(de, rotulos);
    return antes
      ? `Atribuído a ${para} (antes: ${antes})`
      : `Atribuído a ${para}`;
  }

  if (/^Lead movido para pool não-atribuído$/.test(bruto)) {
    return "Voltou para sem dono";
  }

  if (/^Lead atribuído automaticamente \(.+\)$/.test(bruto)) {
    return "Atribuído automaticamente pelas regras de distribuição";
  }

  // Lead criado via webhook (regra) [— possível duplicidade…]
  m = bruto.match(/^Lead criado via webhook \(([^)]+)\)([\s\S]*)$/);
  if (m) {
    const semRegra = m[1] === "pool_default";
    const duplicado = /duplicidade/i.test(m[2] ?? "");
    return `Chegou pelo site. ${
      semRegra
        ? "Ficou sem dono: nenhuma regra de distribuição se aplicou."
        : "Foi distribuído por uma regra."
    }${duplicado ? " Possível duplicidade por CPF ou CNPJ." : ""}`;
  }

  // Lead criado manualmente por X [(engine: …)] [— possível duplicidade…]
  m = bruto.match(/^Lead criado manualmente por ([\s\S]+?)(?: \(engine: [^)]*\))?(?: — [\s\S]*)?$/);
  if (m) {
    const duplicado = /duplicidade/i.test(bruto);
    return `Criado por ${m[1]}.${duplicado ? " Possível duplicidade por CNPJ." : ""}`;
  }

  // A Heloísa deixou de conduzir
  if (bruto.startsWith("Bot cedeu a vez:")) {
    return limparResidual(
      bruto.replace(/^Bot cedeu a vez:/, "A Heloísa parou de conduzir:"),
      rotulos,
    );
  }

  return limparResidual(bruto, rotulos);
}
