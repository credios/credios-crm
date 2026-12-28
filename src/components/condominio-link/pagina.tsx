"use client";

import { useEffect, useRef, useState } from "react";

import { PortalShell } from "@/components/portal/portal-shell";
import { linkWhatsApp, numeroLegivel } from "@/components/portal/textos";
import type { PaginaCondominio } from "@/lib/condominio/link";
import {
  CARENCIAS,
  efeitoDaCarencia,
  type EscolhaCondominio,
  escolhaNaUrl,
  linhaEscolhida,
  simularCondominio,
  VALIDADE_LINK_DIAS,
} from "@/lib/condominio/simulacao";
import {
  dinheiro,
  oCondominio,
  parcelas,
  porUnidade,
  textoWhatsApp,
  total,
  validade,
} from "@/lib/condominio/textos";

import { Abertura } from "./abertura";
import { Ata } from "./ata";
import { Conta } from "./conta";
import { Documentos } from "./documentos";
import { BOTAO_LINHA, semQuebra, TEXTO_CLARO } from "./estilos";
import { EscolhaDaCarencia, EscolhaDoPrazo } from "./opcoes";
import { Barra, Parcela } from "./parcela";
import { Valor } from "./valor";
import { comPontos, lerReais } from "./valor-digitado";

type Props = Pick<PaginaCondominio, "condominio" | "condicoes" | "limites" | "unidadesDoCadastro" | "validaAte" | "contato"> & {
  token: string;
  /** Endereço público desta página, sem a escolha. */
  url: string;
  /** O valor com que o link foi gerado. */
  valorPedido: number;
  escolhaInicial: EscolhaCondominio;
};

/** Simulação de crédito do condomínio: escolher, ver a parcela, mandar para o conselho e saber o que juntar. */
export function CondominioPagina(p: Props) {
  const { token, condominio, condicoes, limites, contato } = p;
  const [texto, setTexto] = useState(comPontos(String(p.escolhaInicial.valor)));
  const [opcoes, setOpcoes] = useState(p.escolhaInicial);
  const resposta = useRef<HTMLDivElement>(null);
  const campos = useRef<HTMLDivElement>(null);

  // Toque dado antes de a página terminar de carregar: o navegador já marcou a
  // opção, mas a conta ainda é a anterior. Vale o que está marcado na tela.
  useEffect(() => {
    const t = setTimeout(() => {
      const marcado = (nome: string) =>
        Number(campos.current?.querySelector<HTMLInputElement>(`input[name="${nome}"]:checked`)?.value);
      const carencia = CARENCIAS.find((c) => c === marcado("carencia"));
      const meses = condicoes.prazos.find((x) => x.meses === marcado("prazo"))?.meses;
      const digitado = campos.current?.querySelector<HTMLInputElement>("#valor")?.value;
      setOpcoes((o) => ({ ...o, carencia: carencia ?? o.carencia, meses: meses ?? o.meses }));
      if (digitado) setTexto(comPontos(digitado));
    }, 0);
    return () => clearTimeout(t);
  }, [condicoes]);

  const numero = lerReais(texto);
  // Null com o valor fora da faixa: nada na página mostra parcela de outro valor.
  const escolha: EscolhaCondominio | null =
    numero !== null && numero >= limites.minimo && numero <= limites.maximo ? { ...opcoes, valor: numero } : null;
  const linha = escolha && linhaEscolhida(escolha, condicoes);

  const quem = oCondominio(condominio.nome);
  const q = escolhaNaUrl(escolha ?? opcoes);
  const ate = semQuebra(validade(p.validaAte, VALIDADE_LINK_DIAS));
  const endereco = `${p.url}?${q}`;
  useEscolhaNaUrl(q, escolha !== null);

  const frase = escolha && linha ? [`${dinheiro(escolha.valor)} em ${parcelas(linha)}`, total(linha), porUnidade(linha)].filter(Boolean).join(". ") : "";

  return (
    <PortalShell
      baixo
      topo={
        <>
          <h1
            className={`leading-tight font-bold tracking-tight text-balance wrap-break-word ${
              condominio.nome.length > 40 ? "text-[min(1.625rem,13vw)] sm:text-3xl" : "text-[min(1.875rem,13vw)] sm:text-4xl"
            } sm:leading-[1.15]`}
          >
            Crédito para {quem}
          </h1>
          <p className="mt-2.5 text-lg leading-relaxed text-blue-100 sm:mt-3">
            Simulação de crédito: escolha o valor e o prazo e veja a parcela.
          </p>
          <p className="mt-0.5 leading-relaxed font-semibold text-balance sm:mt-0 sm:text-lg">{ate}</p>
          <nav aria-label="Nesta página" className="mt-4 flex flex-wrap gap-x-7 gap-y-3">
            <a href="#documentos" className={TEXTO_CLARO}>
              Documentos
            </a>
            {linha && (
              <a href="#ata" className={TEXTO_CLARO}>
                Texto para a ata
              </a>
            )}
          </nav>
        </>
      }
    >
      <main className="group/pagina mx-auto max-w-6xl px-5 pt-7 pb-14 selection:bg-blue-100 selection:text-blue-950 sm:px-8 sm:pt-10 lg:pb-24">
        <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div ref={campos} className="min-w-0 space-y-10">
            <Valor
              texto={texto}
              valido={escolha !== null}
              limites={limites}
              pedido={p.valorPedido}
              onMudar={setTexto}
            />
            <EscolhaDaCarencia
              carencia={opcoes.carencia}
              efeito={escolha && efeitoDaCarencia(escolha, condicoes)}
              onMudar={(carencia) => setOpcoes({ ...opcoes, carencia })}
            />
            <EscolhaDoPrazo
              valor={escolha && escolha.valor}
              condicoes={condicoes}
              linhas={escolha && simularCondominio(escolha, condicoes)}
              meses={opcoes.meses}
              onMudar={(meses) => setOpcoes({ ...opcoes, meses })}
            />
          </div>

          <div ref={resposta} className="mt-10 min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
            <Parcela
              linha={linha}
              unidades={opcoes.unidades}
              unidadesDoCadastro={p.unidadesDoCadastro}
              limites={limites}
              validade={ate}
              mensagem={
                escolha && linha
                  ? textoWhatsApp({ nome: condominio.nome, escolha, linha, validaAte: p.validaAte, url: endereco })
                  : ""
              }
              endereco={endereco}
              pdf={`/api/public/condominio/${token}/pdf?${q}`}
              onUnidades={(unidades) => setOpcoes({ ...opcoes, unidades })}
            />
          </div>

          <div className="mt-10 min-w-0 space-y-14 lg:col-start-1 lg:row-start-2">
            {escolha && linha && <Conta escolha={escolha} linha={linha} />}
            <Documentos nome={condominio.nome} contato={contato} />
            {escolha && linha && <Ata condominio={condominio} escolha={escolha} linha={linha} />}
            <section aria-labelledby="duvida">
              <h2 id="duvida" className="text-2xl font-bold tracking-tight">
                Ficou com dúvida?
              </h2>
              <p className="mt-1.5 leading-relaxed text-pretty text-charcoal-500">
                {contato.nome ? `Quem atende o condomínio é ${contato.nome}, ` : "Fale com a gente "}pelo WhatsApp{" "}
                {numeroLegivel(contato.numero)}.
              </p>
              <a
                href={linkWhatsApp(
                  contato.numero,
                  escolha && linha
                    ? `Olá! Simulei o crédito para ${quem}: ${dinheiro(escolha.valor)} em ${parcelas(linha)}. Quero conversar sobre isso.`
                    : `Olá! Quero conversar sobre o crédito para ${quem}.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className={`mt-5 w-full sm:w-auto ${BOTAO_LINHA}`}
              >
                Falar com {contato.nome ?? "a Credios"}
              </a>
            </section>
          </div>
        </div>
        {linha && <Barra linha={linha} alvo={resposta} />}
      </main>
      <Recado texto={frase} />
      <Abertura token={token} />
    </PortalShell>
  );
}

/** O endereço acompanha a escolha, sem recarregar. Com pausa: o Safari limita trocas seguidas. */
function useEscolhaNaUrl(q: string, valida: boolean) {
  const atual = useRef(q);
  useEffect(() => {
    if (!valida || q === atual.current) return;
    const t = setTimeout(() => {
      atual.current = q;
      window.history.replaceState(null, "", `?${q}`);
    }, 300);
    return () => clearTimeout(t);
  }, [q, valida]);
}

/** Para o leitor de tela: a parcela nova, depois que a pessoa para de mexer. */
function Recado({ texto }: { texto: string }) {
  const inicial = useRef(texto);
  const [dito, setDito] = useState("");
  useEffect(() => {
    if (texto === inicial.current) return;
    const t = setTimeout(() => {
      inicial.current = "";
      setDito(texto);
    }, 700);
    return () => clearTimeout(t);
  }, [texto]);
  return (
    <p role="status" className="sr-only">
      {dito}
    </p>
  );
}
