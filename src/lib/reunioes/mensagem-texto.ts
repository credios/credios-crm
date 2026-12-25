// Mensagem que o consultor manda depois da reunião: montagem do texto e as
// travas sobre o que a IA escreveu. Puro — tests/reuniao-mensagem.test.ts.

import type { ResultadoReuniao } from "./desfecho";

export type PassoCombinado = { texto: string; documentos: boolean };

export type LeituraDoResumo = {
  /** O cliente quer seguir? */
  segue: boolean;
  passos: PassoCombinado[];
  /** Dia em que o consultor disse que volta a falar, "AAAA-MM-DD". */
  retorno: string | null;
};

const MAX_PASSOS = 5;

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const numeros = (t: string) => t.match(/\d+/g) ?? [];

/** Assunto interno: nunca vai ao cliente, nem que o consultor tenha escrito. */
const INTERNO = /comiss|\bscore\b|\bquod\b|serasa|restric/;
/** Promessa que só vale se o consultor disse: a palavra e a raiz que ele precisa ter usado. */
const PROMESSAS: [RegExp, string][] = [
  [/aprovad/, "aprov"],
  [/garantid|garanto|garantimos/, "garant"],
  [/liberad/, "liber"],
  [/certeza/, "certeza"],
];

/**
 * Um passo só passa se não inventou nada: todo número dele está no resumo,
 * nenhuma palavra de promessa que o consultor não usou, nada interno.
 */
export function passoConfiavel(texto: string, resumo: string): boolean {
  const t = semAcento(texto);
  const r = semAcento(resumo);
  if (INTERNO.test(t)) return false;
  if (PROMESSAS.some(([palavra, raiz]) => palavra.test(t) && !r.includes(raiz))) return false;
  const conhecidos = new Set(numeros(r));
  return numeros(t).every((n) => conhecidos.has(n));
}

const limpo = (t: string) =>
  t
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .replace(/^\s*(?:\d+[.)]|[-•*])\s*/, "")
    .trim();

/** Confere a resposta da IA contra o resumo. `hoje`: "AAAA-MM-DD" em Brasília. */
export function conferirLeitura(bruta: unknown, resumo: string, hoje: string): LeituraDoResumo {
  const b = (bruta ?? {}) as { segue?: unknown; passos?: unknown; retorno?: unknown };
  const passos = (Array.isArray(b.passos) ? b.passos : [])
    .map((p) => {
      const o = (p ?? {}) as { texto?: unknown; documentos?: unknown };
      return { texto: limpo(typeof o.texto === "string" ? o.texto : ""), documentos: o.documentos === true };
    })
    .filter((p) => p.texto.length > 3 && p.texto.length <= 300 && passoConfiavel(p.texto, resumo))
    .slice(0, MAX_PASSOS);
  return { segue: b.segue !== false, passos, retorno: diaFuturo(b.retorno, hoje) };
}

/** "AAAA-MM-DD" depois de hoje e em até 60 dias; senão, null. */
export function diaFuturo(v: unknown, hoje: string): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00-03:00`);
  if (Number.isNaN(d.getTime())) return null;
  const dias = Math.round((d.getTime() - new Date(`${hoje}T12:00:00-03:00`).getTime()) / 86_400_000);
  return dias >= 1 && dias <= 60 ? v : null;
}

const FIM = "Qualquer dúvida, é só me chamar.";

/** "Marina, foi um prazer conversar com você! Deixo aqui o que combinamos: …" */
export function mensagemDaReuniao(
  primeiroNome: string,
  leitura: LeituraDoResumo,
  linkDocs: string | null,
): string {
  const abre = `${primeiroNome}, foi um prazer conversar com você!`;
  if (!leitura.segue) {
    return `${abre} Agradeço por ter me contado os seus planos.\n\nSe a situação mudar, é só me chamar por aqui, vai ser um prazer te ajudar.`;
  }
  const passos = leitura.passos.map((p) => ({ ...p }));
  if (linkDocs) {
    const doc = passos.find((p) => p.documentos);
    if (doc) doc.texto = `${doc.texto.replace(/[.:]\s*$/, "")}:\n${linkDocs}`;
    else {
      passos.push({
        documentos: true,
        texto: `Os documentos você me manda por este link, no seu tempo, e pode ser aos poucos:\n${linkDocs}`,
      });
    }
  }
  const frases = passos.map((p) => (/[.!?]$|https?:\/\/\S+$/.test(p.texto) ? p.texto : `${p.texto}.`));
  if (frases.length === 0) return `${abre}\n\n${FIM}`;
  if (frases.length === 1) return `${abre} Deixo aqui o que combinamos:\n\n${frases[0]}\n\n${FIM}`;
  return `${abre} Deixo aqui o que combinamos:\n\n${frases.map((f, i) => `${i + 1}. ${f}`).join("\n")}\n\n${FIM}`;
}

/** Texto pronto para os outros desfechos (sem IA). `quando`: "hoje às 10h". */
export function mensagemSemReuniao(
  resultado: Exclude<ResultadoReuniao, "realizada">,
  p: { primeiroNome: string; quando: string; linkAgenda: string | null; novaData?: string | null; meetLink?: string | null },
): string {
  // O cliente já tem outro horário: confirma esse, em vez de oferecer a agenda.
  if (p.novaData && resultado !== "remarcada") {
    const abre =
      resultado === "no_show"
        ? `Oi, ${p.primeiroNome}! Te esperei na nossa conversa ${p.quando} e acabamos não nos encontrando. Espero que esteja tudo bem por aí.`
        : `Oi, ${p.primeiroNome}! Te peço desculpas: tive um imprevisto e não consegui entrar na nossa conversa ${p.quando}.`;
    return `${abre}\n\nVi que já temos um novo horário: ${p.novaData}. Nos falamos lá.${
      p.meetLink ? `\n\nO link para entrar é este:\n${p.meetLink}` : ""
    }\n\nSe quiser adiantar algo antes disso, é só me chamar.`;
  }
  const marcar = p.linkAgenda
    ? `Se quiser, escolha o melhor horário aqui:\n${p.linkAgenda}`
    : "Me diga um dia e um horário bons para você e eu já deixo marcado.";
  switch (resultado) {
    case "no_show":
      return `Oi, ${p.primeiroNome}! Te esperei na nossa conversa ${p.quando} e acabamos não nos encontrando. Espero que esteja tudo bem por aí.\n\n${marcar}\n\nSe preferir, também posso te ligar.`;
    case "consultor_ausente":
      return `Oi, ${p.primeiroNome}! Te peço desculpas: tive um imprevisto e não consegui entrar na nossa conversa ${p.quando}.\n\n${marcar}\n\nSe preferir, te ligo quando for melhor para você.`;
    case "remarcada":
      return `${p.primeiroNome}, nossa conversa ficou para ${p.novaData ?? "a nova data"}.${
        p.meetLink ? `\n\nO link para entrar é este:\n${p.meetLink}` : ""
      }\n\nSe precisar mudar, é só me avisar por aqui.`;
  }
}
