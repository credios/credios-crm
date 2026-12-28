"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { BOTAO_TEXTO } from "@/components/portal/estilos";
import type { LimitesValor } from "@/lib/condominio/simulacao";
import { dinheiro } from "@/lib/condominio/textos";
import { reaisPorExtenso } from "@/lib/formatters/extenso";

import { BOTAO_LINHA, semQuebra } from "./estilos";
import { comPontos, curto, lerReais, passoDoValor, posicaoDoCursor } from "./valor-digitado";

/** Quem para de digitar com o valor fora da faixa recebe o aviso sem precisar sair do campo. */
const PAUSA_MS = 1200;

export function Valor({
  texto,
  valido,
  limites,
  pedido,
  onMudar,
}: {
  texto: string;
  valido: boolean;
  limites: LimitesValor;
  pedido: number;
  onMudar: (texto: string) => void;
}) {
  const [avisar, setAvisar] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  const primeiroToque = useRef(false);
  const numero = lerReais(texto);
  const erro = avisar && !valido;

  useEffect(() => {
    const t = setTimeout(() => setAvisar(true), PAUSA_MS);
    return () => clearTimeout(t);
  }, [texto]);

  function digitar(e: ChangeEvent<HTMLInputElement>) {
    const c = e.currentTarget;
    const novo = comPontos(c.value);
    const cursor = posicaoDoCursor(c.value, c.selectionStart ?? c.value.length, novo);
    // Escrito direto no campo: o React encontra o valor igual e não mexe no cursor.
    c.value = novo;
    c.setSelectionRange(cursor, cursor);
    setAvisar(false);
    onMudar(novo);
  }

  const definir = (v: number) => onMudar(comPontos(String(v)));
  const base = numero ?? pedido;
  const mais = passoDoValor(base);
  // Para baixo vale o passo de quem está logo abaixo: 200 desce para 190, de onde o + volta a 200.
  const menos = passoDoValor(base - 1);
  const somar = (v: number) => definir(Math.min(Math.max(base + v, limites.minimo), limites.maximo));

  return (
    <section>
      <h2 className="text-xl font-bold tracking-tight">
        <label htmlFor="valor">De quanto o condomínio precisa?</label>
      </h2>
      <div className="mt-3 flex flex-wrap gap-3">
        <div
          className={`flex min-h-16 min-w-0 flex-[1_1_15rem] items-center gap-2.5 rounded-xl border-2 bg-white px-4 text-[min(1.875rem,9vw)] font-bold tracking-tight has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-700 ${erro ? "border-red-900" : "border-charcoal-300"}`}
        >
          <span aria-hidden className="font-semibold text-charcoal-400">
            R$
          </span>
          <input
            ref={campo}
            id="valor"
            type="text"
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            value={texto}
            onChange={digitar}
            // Entrou no campo: o número todo fica selecionado, e digitar troca o valor. O segundo toque põe o cursor.
            onFocus={(e) => {
              primeiroToque.current = true;
              e.currentTarget.select();
            }}
            onClick={(e) => {
              const c = e.currentTarget;
              if (primeiroToque.current && c.selectionStart === c.selectionEnd) c.select();
              primeiroToque.current = false;
            }}
            onBlur={() => {
              setAvisar(true);
              if (numero !== null) definir(numero);
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            aria-invalid={erro}
            aria-describedby="valor-ajuda"
            className="w-full min-w-0 bg-transparent tabular-nums outline-none"
          />
        </div>
        <div className="flex flex-[1_1_18rem] flex-wrap gap-3 sm:flex-none">
          <Passo sinal="−" nome="Diminuir" passo={menos} parado={base <= limites.minimo} onClick={() => somar(-menos)} />
          <Passo sinal="+" nome="Aumentar" passo={mais} parado={base >= limites.maximo} onClick={() => somar(mais)} />
        </div>
      </div>
      <div id="valor-ajuda" className="mt-3 leading-relaxed text-pretty">
        {erro ? (
          <p role="alert" className="font-semibold text-red-900">
            {numero === null
              ? "Digite o valor para ver as parcelas."
              : semQuebra(
                  `Você digitou ${dinheiro(numero)}. ${numero < limites.minimo ? `O mínimo é ${curto(limites.minimo)}` : `O máximo é ${curto(limites.maximo)}`}. Mude o valor para ver as parcelas.`,
                )}
          </p>
        ) : (
          <p className="font-semibold first-letter:uppercase">{numero === null ? "\u00a0" : reaisPorExtenso(numero)}</p>
        )}
        <p className="text-charcoal-500">
          {semQuebra(`Dá para simular de ${curto(limites.minimo)} a ${curto(limites.maximo)}.`)}{" "}
          {numero !== pedido && (
            <button type="button" className={`${BOTAO_TEXTO} whitespace-nowrap`} onClick={(e) => {
                definir(pedido);
                // O botão some. Pelo teclado, o foco volta ao campo; no toque, não, para não abrir o teclado do celular.
                if (e.detail === 0) campo.current?.focus();
              }}
            >
              Voltar para {curto(pedido)}
            </button>
          )}
        </p>
      </div>
    </section>
  );
}

function Passo({
  sinal,
  nome,
  passo,
  parado,
  onClick,
}: {
  sinal: string;
  nome: string;
  passo: number;
  parado: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${nome} ${curto(passo)}`}
      // Sem `disabled`: quem chega ao limite pelo teclado não perde o foco.
      aria-disabled={parado}
      onClick={() => !parado && onClick()}
      className={`flex-1 whitespace-nowrap px-4! sm:min-h-16 sm:w-38 sm:flex-none ${BOTAO_LINHA} aria-disabled:cursor-default aria-disabled:border-ivory-subtle aria-disabled:text-charcoal-300`}
    >
      {sinal} {curto(passo)}
    </button>
  );
}
