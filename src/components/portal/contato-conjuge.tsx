"use client";

import { useId, useRef, useState } from "react";

import { lerCelular, lerEmail } from "@/lib/documentos/contato";
import type { ItemPagina } from "@/lib/portal/checklist";

import { BOTAO_TEXTO, FOCO } from "./estilos";
import { Cadeado } from "./pedido/icones";
import type { Portal } from "./use-portal";

type Campo = "telefone" | "email";

const CAMPO: Record<Campo, { rotulo: string; exemplo: string; erro: string; vazio: string }> = {
  telefone: {
    rotulo: "Celular com DDD",
    exemplo: "(47) 99999-9999",
    erro: "Confira o número: são o DDD e mais 9 dígitos.",
    vazio: "Escreva o celular com DDD.",
  },
  email: {
    rotulo: "E-mail",
    exemplo: "nome@exemplo.com.br",
    erro: "Confira o e-mail: parece que falta alguma parte.",
    vazio: "Escreva o e-mail.",
  },
};
const certo = (c: Campo, v: string) => !!(c === "telefone" ? lerCelular(v) : lerEmail(v));

/**
 * Telefone e e-mail do cônjuge: o item da lista que se escreve em vez de
 * enviar. Pede só o que falta, e o que já temos aparece mascarado.
 */
export function ContatoConjuge({
  item,
  onSalvar,
  botao,
}: {
  item: ItemPagina;
  onSalvar: Portal["salvarContato"];
  /** Aparência do botão principal em cada versão da página. */
  botao: string;
}) {
  const id = useId();
  const caixa = useRef<HTMLFormElement>(null);
  const [valores, setValores] = useState({ telefone: "", email: "" });
  const [erros, setErros] = useState<Partial<Record<Campo, string>>>({});
  const [corrigindo, setCorrigindo] = useState(false);
  const [estado, setEstado] = useState<"parado" | "salvando" | "falhou">("parado");

  const temos = { telefone: null, email: null, sossego: "", ...item.contato };
  const guardados = (["telefone", "email"] as const).filter((c) => temos[c]);
  const pedidos = (["telefone", "email"] as const).filter((c) => corrigindo || !temos[c]);

  async function salvar() {
    // Corrigindo, campo vazio fica como está; faltando, os dois são pedidos.
    const novos: typeof erros = {};
    for (const c of pedidos) {
      const v = valores[c].trim();
      if (!v ? !temos[c] : !certo(c, v)) novos[c] = v ? CAMPO[c].erro : CAMPO[c].vazio;
    }
    // Só um dos dois à mão: guarda o que veio, e o outro continua na lista.
    const algum = pedidos.some((c) => valores[c].trim() && !novos[c]);
    const errado = pedidos.some((c) => valores[c].trim() && novos[c]);
    if (errado || !algum) {
      setErros(novos);
      const primeiro = pedidos.find((c) => novos[c]);
      if (primeiro) caixa.current?.querySelector<HTMLInputElement>(`[data-campo="${primeiro}"]`)?.focus();
      return;
    }
    setErros({});
    setEstado("salvando");
    const ok = await onSalvar(valores);
    setEstado(ok ? "parado" : "falhou");
    if (!ok) return;
    setValores({ telefone: "", email: "" });
    setCorrigindo(false);
    caixa.current?.focus({ preventScroll: true });
  }

  return (
    <form
      ref={caixa}
      tabIndex={-1}
      noValidate
      aria-label={item.rotulo}
      className="max-w-xl outline-none"
      onSubmit={(e) => {
        e.preventDefault();
        if (estado !== "salvando") void salvar();
      }}
    >
      {/* O que mais faz a pessoa hesitar aqui: "vão ligar para ela?". Vem antes dos campos. */}
      {temos.sossego && (
        <p className="mb-5 flex gap-3 rounded-xl bg-blue-50 px-4 py-3.5 leading-relaxed text-pretty">
          <span className="text-blue-700">
            <Cadeado />
          </span>
          <span>
            <strong className="font-semibold">É só para o cadastro.</strong>{" "}
            {temos.sossego.charAt(0).toUpperCase() + temos.sossego.slice(1)}.
          </span>
        </p>
      )}
      {guardados.length > 0 && !corrigindo && (
        <p className="leading-relaxed text-charcoal-500">
          Já temos {guardados.map((c) => temos[c]).join(" e ")}.{" "}
          <button type="button" className={BOTAO_TEXTO} onClick={() => setCorrigindo(true)}>
            Corrigir
          </button>
        </p>
      )}
      {pedidos.length > 0 && (
        <>
          <div className={`grid gap-4 sm:grid-cols-2 ${guardados.length && !corrigindo ? "mt-4" : ""}`}>
            {pedidos.map((c) => (
              <div key={c}>
                <label htmlFor={`${id}-${c}`} className="font-semibold">
                  {CAMPO[c].rotulo}
                </label>
                {/* Sem preenchimento automático: o navegador poria o contato do próprio cliente. */}
                <input
                  id={`${id}-${c}`}
                  data-campo={c}
                  name={`conjuge-${c}`}
                  type={c === "telefone" ? "tel" : "email"}
                  inputMode={c === "telefone" ? "tel" : "email"}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={c === "telefone" ? 40 : 120}
                  placeholder={CAMPO[c].exemplo}
                  value={valores[c]}
                  aria-invalid={!!erros[c]}
                  aria-describedby={erros[c] ? `${id}-${c}-erro` : undefined}
                  onChange={(e) => {
                    setValores((v) => ({ ...v, [c]: e.target.value }));
                    if (erros[c]) setErros((x) => ({ ...x, [c]: undefined }));
                  }}
                  className={`mt-1.5 block min-h-13 w-full rounded-xl border-2 bg-white px-4 text-lg placeholder:text-charcoal-300 ${FOCO} ${
                    erros[c] ? "border-red-800" : "border-charcoal-200"
                  }`}
                />
                {erros[c] && (
                  <p id={`${id}-${c}-erro`} className="mt-1.5 leading-snug text-red-900">
                    {erros[c]}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
            <button type="submit" disabled={estado === "salvando"} className={botao}>
              {estado === "salvando" ? "Salvando…" : "Salvar"}
            </button>
            {corrigindo && (
              <button
                type="button"
                className={`${BOTAO_TEXTO} self-start sm:self-auto`}
                onClick={() => {
                  setCorrigindo(false);
                  setErros({});
                }}
              >
                Deixar como está
              </button>
            )}
          </div>
        </>
      )}
      <p role="status" className={estado === "falhou" ? "mt-3 text-red-900" : "sr-only"}>
        {estado === "falhou" ? "Não conseguimos salvar agora. Tente de novo." : ""}
      </p>
    </form>
  );
}
