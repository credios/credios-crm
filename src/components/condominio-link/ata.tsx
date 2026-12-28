"use client";

import { useRef } from "react";

import type { EscolhaCondominio, LinhaCondominio } from "@/lib/condominio/simulacao";
import { APOIO_DA_ATA, PAUTA_DA_ATA, SOBRE_A_ASSEMBLEIA, SOBRE_A_CESSAO, textoDaAta } from "@/lib/condominio/textos";

import { useCopiar } from "./copiar";
import { BOTAO_CHEIO, PAINEL, semQuebra } from "./estilos";

/** Valores e prazos em destaque: é o que a assembleia confere antes de votar. */
const NUMEROS = /(R\$\s[\d.,]*\d|\d+\sparcelas mensais)/;

export function Ata({
  condominio,
  escolha,
  linha,
}: {
  condominio: { nome: string; cnpj: string | null; finalidade: string | null };
  escolha: EscolhaCondominio;
  linha: LinhaCondominio;
}) {
  const { estado, copiar } = useCopiar();
  const caixa = useRef<HTMLDivElement>(null);
  const paragrafos = textoDaAta({ ...condominio, escolha, linha });

  async function copiarTudo() {
    const deu = await copiar([`Pauta: ${PAUTA_DA_ATA}`, ...paragrafos].join("\n\n"));
    // Cópia negada (navegador de dentro do WhatsApp): o texto fica selecionado.
    if (!deu && caixa.current) window.getSelection()?.selectAllChildren(caixa.current);
  }

  return (
    <section aria-labelledby="ata">
      <h2 id="ata" className="scroll-mt-8 text-2xl font-bold tracking-tight">
        Texto para a ata da assembleia
      </h2>
      <p className="mt-1.5 leading-relaxed text-pretty text-charcoal-500">
        {APOIO_DA_ATA}
      </p>
      <div className={`mt-5 px-5 py-6 sm:px-7 sm:py-7 ${PAINEL}`}>
        <div ref={caixa} className="text-lg leading-relaxed text-pretty">
          <h3 className="text-base font-semibold text-charcoal-500">Na pauta da convocação</h3>
          <p className="mt-1">{PAUTA_DA_ATA}</p>
          <h3 className="mt-6 text-base font-semibold text-charcoal-500">Na ata</h3>
          <div className="mt-1 space-y-4">
            {paragrafos.map((p, i) => (
              <p key={i}>
                {semQuebra(p)
                  .split(NUMEROS)
                  .map((t, j) =>
                    j % 2 ? (
                      <strong key={j} className="font-bold">
                        {t}
                      </strong>
                    ) : (
                      t
                    ),
                  )}
              </p>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => void copiarTudo()} className={`mt-7 w-full sm:w-52 ${BOTAO_CHEIO}`}>
          {estado === "copiado" ? "Copiado" : "Copiar o texto"}
        </button>
        <p role="status" className={estado === "falhou" ? "mt-3 leading-relaxed text-charcoal-500" : "sr-only"}>
          {estado === "copiado"
            ? "Texto copiado"
            : estado === "falhou"
              ? "Não deu para copiar sozinho. O texto já está selecionado: toque nele e escolha Copiar."
              : ""}
        </p>
      </div>
      <p className="mt-4 leading-relaxed text-pretty text-charcoal-500">{SOBRE_A_CESSAO}</p>
      <p className="mt-3 leading-relaxed text-pretty text-charcoal-500">{SOBRE_A_ASSEMBLEIA}</p>
    </section>
  );
}
