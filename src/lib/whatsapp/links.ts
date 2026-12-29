// Links que os assistentes podem mandar (owner, 28/12/2026: "se os links forem
// confiáveis, não tem problema nenhum em um agente mandar"). Confiável é o
// endereço oficial desta lista ou o que nós mesmos já escrevemos na conversa ou
// na orientação. O que o cliente mandou não vira confiável por ele ter mandado.

/** Site e tudo o que fica dentro dele. gov.br só é registrado para órgão público. */
const SITES_CONFIAVEIS = ["credios.com.br", "gov.br", "iti.br", "ridigital.org.br"];

/** Páginas da Credios que ela pode citar. As outras (portal do cliente) têm código próprio. */
const PAGINAS_CREDIOS = [
  "credios.com.br",
  "credios.com.br/e-a-credios",
  "credios.com.br/simulador",
  "credios.com.br/politica-privacidade",
];

const RE_LINK =
  /https?:\/\/\S+|(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|br|net|org|gov|me|io|app|ly|link|info|site|online|co|gl)(?![\w@-])(?::\d+)?(?:[/?#]\S*)?/giu;

const limpar = (url: string) =>
  url
    .toLowerCase()
    .replace(/[.,;:!?)\]}'"”]+$/u, "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");

/** Os endereços escritos no texto, como estão. */
export function linksNoTexto(texto: string): string[] {
  return [...texto.matchAll(RE_LINK)].map((m) => m[0].replace(/[.,;:!?)\]}'"”]+$/u, ""));
}

/** O primeiro endereço do texto que não é confiável. `nossos`: o que nós já escrevemos. */
export function linkDuvidoso(texto: string, nossos: string[] = []): string | null {
  const conhecidos = new Set([...PAGINAS_CREDIOS, ...nossos.flatMap(linksNoTexto).map(limpar)]);
  for (const link of linksNoTexto(texto)) {
    const alvo = limpar(link);
    if (conhecidos.has(alvo)) continue;
    const site = alvo.split(/[/?#:]/)[0]!;
    // "credios.com.br/qualquer-coisa" pode não existir, ou ser a página de outro cliente.
    if (site === "credios.com.br" || site.endsWith(".credios.com.br")) return link;
    // "gov.br@golpe.com" e parecidos: o site de verdade vem depois do @.
    if (alvo.includes("@")) return link;
    if (!SITES_CONFIAVEIS.some((s) => site === s || site.endsWith(`.${s}`))) return link;
  }
  return null;
}

/** O texto sem os endereços, para conferir telefone e valores sem tropeçar neles. */
export function semLinks(texto: string): string {
  return texto.replace(RE_LINK, " ");
}

/** Tira a frase do link que não é confiável (a segunda tentativa também errou). */
export function tirarLinkDuvidoso(texto: string, nossos: string[] = []): string {
  if (!linkDuvidoso(texto, nossos)) return texto;
  const resto = texto
    .split("\n")
    .map((linha) =>
      linha
        .split(/(?<=[.!?])\s+/)
        .filter((f) => !linkDuvidoso(f, nossos))
        .join(" "),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  // Era a mensagem inteira: sai só o endereço.
  return resto || semLinks(texto).replace(/ {2,}/g, " ").trim();
}
