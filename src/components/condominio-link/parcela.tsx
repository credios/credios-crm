"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

import { FOCO } from "@/components/portal/estilos";
import { linkWhatsApp } from "@/components/portal/textos";
import { type LinhaCondominio, type LimitesValor, MAX_UNIDADES } from "@/lib/condominio/simulacao";
import { dinheiro, porUnidade, SUJEITA, total } from "@/lib/condominio/textos";

import { useCopiar } from "./copiar";
import { BOTAO_BRANCO, BOTAO_LINHA_CLARA, FOCO_CLARO, semQuebra, TEXTO_CLARO } from "./estilos";
import { curto, lerReais } from "./valor-digitado";

type Props = {
  linha: LinhaCondominio | null;
  /** Null: o síndico não pediu o valor por unidade, e a página não mostra. */
  unidades: number | null;
  unidadesDoCadastro: number | null;
  limites: LimitesValor;
  validade: string;
  mensagem: string;
  /** Endereço desta página com a simulação escolhida. */
  endereco: string;
  pdf: string;
  onUnidades: (n: number | null) => void;
};

/** A resposta: a frase que o síndico lê em voz alta na assembleia, e como mandar para os outros. */
export function Parcela(p: Props) {
  const { linha, limites, validade, mensagem, endereco, pdf } = p;
  return (
    <section
      aria-labelledby="parcela"
      className="-mx-5 bg-blue-950 px-5 py-8 text-white sm:mx-0 sm:rounded-2xl sm:px-7 lg:[@media(min-height:560px)]:sticky lg:[@media(min-height:560px)]:top-8"
    >
      <h2 id="parcela" tabIndex={-1} className="scroll-mt-10 text-lg font-semibold text-blue-100 outline-none">
        {linha ? (
          <>
            {linha.meses} {linha.meses === 1 ? "parcela" : "parcelas"} de{" "}
            <span className="mt-0.5 block text-[min(2.375rem,10.5vw)] leading-tight font-bold tracking-tight whitespace-nowrap text-white tabular-nums">
              {dinheiro(linha.parcela)}
            </span>
          </>
        ) : (
          "A parcela aparece aqui"
        )}
      </h2>
      {linha ? (
        <>
          <p className="mt-1.5 text-xl font-semibold tabular-nums">{semQuebra(total(linha))}</p>
          <PorUnidade linha={linha} unidades={p.unidades} doCadastro={p.unidadesDoCadastro} onMudar={p.onUnidades} />
          <p className="mt-5 border-t border-blue-900 pt-4 leading-relaxed text-pretty text-blue-100">
            <span className="font-semibold text-white">{validade}.</span> {SUJEITA}
          </p>
          <Compartilhar mensagem={mensagem} endereco={endereco} pdf={pdf} />
        </>
      ) : (
        <p className="mt-2 leading-relaxed text-blue-100">
          {semQuebra(`Digite um valor de ${curto(limites.minimo)} a ${curto(limites.maximo)}.`)}
        </p>
      )}
    </section>
  );
}

function PorUnidade({
  linha,
  unidades,
  doCadastro,
  onMudar,
}: {
  linha: LinhaCondominio;
  unidades: number | null;
  doCadastro: number | null;
  onMudar: (n: number | null) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const porCada = porUnidade(linha);

  if (aberto) {
    return (
      <form
        noValidate
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          const digitado = String(new FormData(e.currentTarget).get("unidades")).trim();
          const n = lerReais(digitado);
          // Campo vazio = desistiu: fecha sem mostrar o valor por unidade.
          if (digitado && (!n || n > MAX_UNIDADES)) return setErro(true);
          onMudar(digitado ? n : null);
          setErro(false);
          setAberto(false);
          // O campo some: o foco volta para o botão que o abriu.
          requestAnimationFrame(() => botao.current?.focus());
        }}
      >
        <label htmlFor="unidades" className="font-semibold">
          Quantas unidades tem o condomínio?
        </label>
        <div className="mt-2 flex gap-3">
          <input
            id="unidades"
            name="unidades"
            type="text"
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            autoFocus
            defaultValue={unidades ?? doCadastro ?? ""}
            onFocus={(e) => e.currentTarget.select()}
            aria-invalid={erro}
            aria-describedby={erro ? "unidades-erro" : undefined}
            className={`min-h-14 w-full min-w-0 rounded-xl border-2 border-blue-300 bg-white px-4 text-xl font-bold text-blue-950 tabular-nums ${FOCO_CLARO}`}
          />
          <button type="submit" className={`shrink-0 ${BOTAO_LINHA_CLARA}`}>
            Calcular
          </button>
        </div>
        {erro && (
          <p id="unidades-erro" role="alert" className="mt-2 font-semibold">
            Digite um número de 1 a {MAX_UNIDADES.toLocaleString("pt-BR")}.
          </p>
        )}
      </form>
    );
  }
  // Um botão só para abrir o campo nos dois casos: o foco não se perde quando a frase entra ou sai.
  return (
    <div className="mt-3 leading-relaxed text-pretty">
      {porCada && (
        <p className="mb-2 text-blue-100">
          {semQuebra(porCada)}, dividindo por igual entre{" "}
          {unidades === 1 ? "1 unidade" : `${unidades?.toLocaleString("pt-BR")} unidades`}.
        </p>
      )}
      <div className="flex flex-wrap gap-x-7 gap-y-3">
        <button ref={botao} type="button" onClick={() => setAberto(true)} className={TEXTO_CLARO}>
          {porCada ? "Mudar o número de unidades" : "Ver o valor por unidade"}
        </button>
        {porCada && (
          <button
            type="button"
            aria-label="Tirar o valor por unidade"
            onClick={() => {
              onMudar(null);
              botao.current?.focus();
            }}
            className={TEXTO_CLARO}
          >
            Tirar
          </button>
        )}
      </div>
    </div>
  );
}

const temCompartilhar = () => typeof navigator.share === "function";

function Compartilhar({ mensagem, endereco, pdf }: Pick<Props, "mensagem" | "endereco" | "pdf">) {
  const { estado, copiar } = useCopiar();
  const doAparelho = useSyncExternalStore(() => () => {}, temCompartilhar, () => false);

  async function outroJeito() {
    if (!doAparelho) return void copiar(endereco);
    try {
      // Os asteriscos são o negrito do WhatsApp; em e-mail ou SMS, sobram.
      await navigator.share({ text: mensagem.replaceAll("*", "") });
    } catch (e) {
      // Fechar a janela de compartilhar também cai aqui.
      if (!(e instanceof DOMException && e.name === "AbortError")) void copiar(endereco);
    }
  }

  return (
    <div className="mt-5 flex flex-col gap-3">
      <a href={linkWhatsApp("", mensagem)} target="_blank" rel="noopener noreferrer" className={BOTAO_BRANCO}>
        Compartilhar no WhatsApp
      </a>
      <a href={pdf} target="_blank" rel="noopener" className={BOTAO_LINHA_CLARA}>
        Baixar em PDF
      </a>
      <p className="mt-2 text-center">
        <button type="button" onClick={() => void outroJeito()} className={TEXTO_CLARO}>
          {estado === "copiado" ? "Link copiado" : doAparelho ? "Enviar de outro jeito" : "Copiar o link"}
        </button>
      </p>
      <p role="status" className={estado === "falhou" ? "text-center leading-relaxed text-blue-100" : "sr-only"}>
        {estado === "copiado"
          ? "Link copiado"
          : estado === "falhou"
            ? "Não deu para copiar. Copie o endereço que está no alto do navegador: ele já leva esta simulação."
            : ""}
      </p>
    </div>
  );
}

/** Celular: a parcela sempre à vista enquanto a pessoa mexe nas opções lá em cima. */
export function Barra({ linha, alvo }: { linha: LinhaCondominio; alvo: RefObject<HTMLElement | null> }) {
  const [abaixo, setAbaixo] = useState(true);

  useEffect(() => {
    if (!alvo.current) return;
    // Margem enorme para cima: o que já passou conta como visto, e só falta ver o que está abaixo da tela.
    const o = new IntersectionObserver(([e]) => setAbaixo(!e!.isIntersecting), {
      rootMargin: "99999px 0px -120px 0px",
    });
    o.observe(alvo.current);
    return () => o.disconnect();
  }, [alvo]);

  // Quem anda pelo teclado não perde o foco atrás da barra.
  useEffect(() => {
    document.documentElement.style.scrollPaddingBottom = abaixo ? "6rem" : "";
    return () => {
      document.documentElement.style.scrollPaddingBottom = "";
    };
  }, [abaixo]);

  function ver() {
    const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const titulo = document.getElementById("parcela");
    titulo?.focus({ preventScroll: true });
    titulo?.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "start" });
  }

  if (!abaixo) return null;
  return (
    <div
      role="region"
      aria-label="Parcela escolhida"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-ivory-subtle bg-white group-has-[input[type=text]:focus]/pagina:hidden motion-safe:animate-in motion-safe:duration-200 motion-safe:slide-in-from-bottom-4 lg:hidden"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-8 [@media(max-height:500px)]:pt-0 [@media(max-height:500px)]:pb-[env(safe-area-inset-bottom)]">
        <p className="leading-snug text-charcoal-500">
          {linha.meses} {linha.meses === 1 ? "parcela" : "parcelas"} de
          <span className="block text-xl font-bold tracking-tight whitespace-nowrap text-blue-950 tabular-nums [@media(max-height:500px)]:ml-1.5 [@media(max-height:500px)]:inline">
            {dinheiro(linha.parcela)}
          </span>
        </p>
        <button
          type="button"
          onClick={ver}
          className={`-mr-3 min-h-11 cursor-pointer rounded-xl px-3 font-semibold whitespace-nowrap text-blue-700 hover:bg-blue-50 ${FOCO}`}
        >
          Ver detalhes
        </button>
      </div>
    </div>
  );
}
