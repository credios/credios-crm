// Reconhece quando o que saiu do celular do consultor é uma mensagem pronta,
// comparando palavras (sem inteligência artificial). Só serve para concluir a
// tarefa e marcar o registro do dia. Na dúvida, não reconhece: a mensagem conta
// como contato do mesmo jeito. Puro.

export type ModeloConhecido = {
  id: string;
  nome: string;
  conteudo: string;
  ativa: boolean;
};

export type Reconhecida = {
  id: string;
  nome: string;
  /** `igual`: quase todo o texto; `ajustada`: a pessoa mexeu ou mandou em partes. */
  como: "igual" | "ajustada";
};

/** Quanto do modelo precisa estar na mensagem. */
const IGUAL = 0.8;
const AJUSTADA = 0.4;
/** Na ajustada, quanto da mensagem precisa ser do modelo. */
const PUREZA_AJUSTADA = 0.6;
/** Distância do segundo colocado: abaixo disso é empate. */
const FOLGA = 0.15;
/** "Bom dia, tudo bem?" não é mensagem pronta. */
const MIN_PALAVRAS = 8;
const TAMANHO = 3;

function palavras(texto: string): string[] {
  return (
    texto
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? []
  );
}

/** Sequências de 3 palavras: ordem importa, palavra solta não conta. */
function sequencias(lista: string[]): string[] {
  const saida: string[] = [];
  for (let i = 0; i + TAMANHO <= lista.length; i++) saida.push(lista.slice(i, i + TAMANHO).join(" "));
  return saida;
}

/** O texto fixo do modelo: variáveis e colchetes mudam a cada cliente. */
const trechosFixos = (conteudo: string) =>
  conteudo.split(/\{\{[^{}]*\}\}|\[[^[\]\n]*\]/).map(palavras);

type Nota = { modelo: ModeloConhecido; cobertura: number; pureza: number };

function comparar(texto: string[], modelo: ModeloConhecido): Nota {
  const fixas = trechosFixos(modelo.conteudo).flatMap(sequencias);
  if (fixas.length < MIN_PALAVRAS - TAMANHO) return { modelo, cobertura: 0, pureza: 0 };
  const daMensagem = sequencias(texto);
  const tem = new Set(daMensagem);
  const doModelo = new Set(fixas);
  const cobertura = fixas.filter((s) => tem.has(s)).length / fixas.length;
  // Palavras da mensagem que fazem parte de algum trecho do modelo.
  const cobertas = new Set<number>();
  daMensagem.forEach((s, i) => {
    if (doModelo.has(s)) for (let k = 0; k < TAMANHO; k++) cobertas.add(i + k);
  });
  return { modelo, cobertura, pureza: cobertas.size / texto.length };
}

/** Mensagem que leva link só é ela se o link foi junto. */
function levouOLink(texto: string, conteudo: string): boolean {
  return (
    (!conteudo.includes("{{link_docs}}") || texto.includes("/portal/")) &&
    (!conteudo.includes("{{link_agenda}}") || texto.includes("/agendar/"))
  );
}

export function reconhecerMensagem(
  texto: string | null | undefined,
  modelos: ModeloConhecido[],
): Reconhecida | null {
  const lista = palavras(texto ?? "");
  if (lista.length < MIN_PALAVRAS) return null;

  const notas = modelos
    .filter((m) => levouOLink(texto ?? "", m.conteudo))
    .map((m) => comparar(lista, m))
    .filter((n) => n.cobertura >= IGUAL || (n.cobertura >= AJUSTADA && n.pureza >= PUREZA_AJUSTADA))
    .sort((a, b) => b.cobertura - a.cobertura);
  if (notas.length === 0) return null;

  // Empate só se resolve entre a mensagem em uso e versões antigas dela.
  const empate = notas.filter((n) => notas[0]!.cobertura - n.cobertura < FOLGA);
  const emUso = empate.filter((n) => n.modelo.ativa);
  const melhor = empate.length === 1 ? empate[0]! : emUso.length === 1 ? emUso[0]! : null;
  if (!melhor) return null;
  return {
    id: melhor.modelo.id,
    nome: melhor.modelo.nome,
    como: melhor.cobertura >= IGUAL ? "igual" : "ajustada",
  };
}
