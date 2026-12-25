"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { CampoPerfil, Pergunta } from "@/lib/portal/checklist";

import { BOTAO_TEXTO, FOCO } from "./estilos";

/**
 * Perguntas que acertam a lista de documentos. Uma por vez, só as que ainda não
 * sabemos; depois viram uma linha com "Corrigir".
 */
export function PortalPerguntas({ token, perguntas }: { token: string; perguntas: Pergunta[] }) {
  const router = useRouter();
  const [corrigindo, setCorrigindo] = useState(false);
  const [salvando, setSalvando] = useState<{ campo: CampoPerfil; valor: string } | null>(null);
  const [erro, setErro] = useState(false);
  const [atualizando, iniciar] = useTransition();

  const semResposta = perguntas.filter((p) => !p.valor);
  const visiveis = corrigindo ? perguntas : semResposta.slice(0, 1);
  const respondidas = perguntas.filter((p) => p.valor);

  async function responder(campo: CampoPerfil, valor: string) {
    setErro(false);
    setSalvando({ campo, valor });
    try {
      const res = await fetch(`/api/portal/${token}/perfil`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ campo, valor }),
      });
      if (!res.ok) throw new Error();
      iniciar(() => router.refresh());
    } catch {
      setErro(true);
    } finally {
      setSalvando(null);
    }
  }

  if (!visiveis.length) {
    return (
      <p className="mt-1 leading-relaxed text-charcoal-500">
        Lista feita para: {respondidas.map(resumo).join(", ")}.{" "}
        <button type="button" className={BOTAO_TEXTO} onClick={() => setCorrigindo(true)}>
          Corrigir
        </button>
      </p>
    );
  }

  return (
    <section
      aria-labelledby="perguntas-titulo"
      className="mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-5 sm:p-6"
    >
      <h3 id="perguntas-titulo" className="text-lg font-bold">
        {corrigindo
          ? "Corrigir as respostas"
          : semResposta.length === 1
            ? "Uma pergunta para acertar a sua lista"
            : `${semResposta.length} perguntas para acertar a sua lista`}
      </h3>
      <div className="mt-4 space-y-6">
        {visiveis.map((p) => {
          const marcado = salvando?.campo === p.campo ? salvando.valor : p.valor;
          return (
            <fieldset key={p.campo} disabled={!!salvando || atualizando}>
              <legend className="font-semibold">{p.texto}</legend>
              {p.ajuda && <p className="mt-1 text-base text-charcoal-500">{p.ajuda}</p>}
              <div className="mt-3 flex flex-wrap gap-2.5">
                {/* Botões, e não opções de rádio: a resposta é salva na hora, e no
                    rádio a primeira seta do teclado já salvaria. */}
                {p.opcoes.map((o) => (
                  <button
                    key={o.valor}
                    type="button"
                    aria-pressed={marcado === o.valor}
                    onClick={() => void responder(p.campo, o.valor)}
                    className={`min-h-12 cursor-pointer rounded-xl border px-4 text-left font-medium ${FOCO} ${
                      marcado === o.valor
                        ? "border-blue-700 bg-blue-700 text-white"
                        : "border-charcoal-300 bg-white hover:border-blue-700"
                    }`}
                  >
                    {o.rotulo}
                  </button>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>
      <p role="status" className="mt-4 text-base text-charcoal-500">
        {erro
          ? "Não conseguimos salvar agora. Toque na resposta de novo."
          : salvando || atualizando
            ? "Atualizando a sua lista…"
            : "A resposta é opcional: serve para pedir só o que o seu caso precisa."}
      </p>
      {corrigindo && (
        <button
          type="button"
          onClick={() => setCorrigindo(false)}
          className={`mt-4 min-h-12 rounded-xl bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 ${FOCO}`}
        >
          Pronto
        </button>
      )}
    </section>
  );
}

/** Resposta em poucas palavras, para a linha "A lista considera". */
function resumo(p: Pergunta): string {
  if (p.campo === "conjugeCompoeRenda") return p.valor === "sim" ? "renda do cônjuge incluída" : "só a sua renda";
  if (p.valor === "outra") return p.campo === "ocupacao" ? "outra ocupação" : "outra ocupação do cônjuge";
  const rotulo = p.opcoes.find((o) => o.valor === p.valor)?.rotulo.toLowerCase() ?? "";
  if (p.campo === "imovelTitular") return `imóvel ${p.valor === "proprio" ? "no seu nome" : rotulo}`;
  if (p.campo === "ocupacao") return OCUPACAO_CURTA[p.valor] ?? rotulo;
  if (p.campo === "conjugeOcupacao") return `cônjuge ${OCUPACAO_CURTA[p.valor] ?? rotulo}`;
  return rotulo;
}

const OCUPACAO_CURTA: Record<string, string> = {
  Empresário: "com empresa",
  CLT: "com carteira assinada",
  "Servidor Público": "no serviço público",
  Aposentado: "com aposentadoria ou pensão",
  Autônomo: "com trabalho autônomo",
};
