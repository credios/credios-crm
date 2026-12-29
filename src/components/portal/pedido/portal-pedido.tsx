"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { juntar } from "@/lib/piloto/mensagens";
import { CHAVE_OUTROS } from "@/lib/documentos/lista";
import { momentoDocumentos, TEXTO_AUTORIZACAO, type Andamento } from "@/lib/piloto/andamento";
import { doMaisFacil } from "@/lib/portal/ajuda";
import type { BlocoPagina } from "@/lib/portal/checklist";
import type { DadosDaPagina } from "@/lib/portal/pagina";

import { ContatoConjuge } from "../contato-conjuge";
import { BOTAO_TEXTO, FOCO } from "../estilos";
import { PortalPerguntas } from "../portal-perguntas";
import { PortalShell } from "../portal-shell";
import { linkWhatsApp, NUMERO_HELOISA } from "../textos";
import { usePortal, type Portal } from "../use-portal";
import { Ajuda } from "./ajuda";
import { Bancos, Caminho } from "./caminho";
import { BOTAO_CHEIO, BOTAO_LINHA, EnvioDoItem } from "./documento";
import { ListaDoPedido, ListaDoResto, useFila } from "./lista";
import { MandarTudo } from "./tudo";

/** Quem volta para a aba depois deste tempo vê a situação de agora. */
const ATUALIZAR_AO_VOLTAR_MS = 60_000;

type Props = { token: string; dados: DadosDaPagina; andamento: Andamento };

/**
 * Página de quem escolheu o atendimento pela Heloísa: manda os documentos e
 * acompanha o pedido. Enquanto falta documento, o envio é o centro; depois, o
 * andamento e os bancos tomam o lugar e o envio recolhe.
 */
export function PortalPedido({ token, dados, andamento }: Props) {
  const portal = usePortal(token, dados, true);
  useAtualizarAoVoltar(portal.enviando > 0);

  const iniciais = doMaisFacil(dados.blocos.find((b) => b.id === "inicial")?.grupos.flatMap((g) => g.itens) ?? []);
  const resto = dados.blocos.filter((b) => b.id !== "inicial");
  const recebidos = iniciais.filter((i) => portal.recemChegados.has(i.key) || portal.chegou(i)).length;
  const total = iniciais.length;
  const contato = iniciais.find((i) => i.contato && !i.ok) ?? null;
  const juntando = !andamento.encerrado && andamento.etapas.find((e) => e.id === "documentos")?.estado !== "feita";

  const momento = juntando ? momentoDocumentos(recebidos, total, portal.separando > 0, !!contato) : andamento;
  // Os documentos ficaram prontos e o centro da página mudou: começa do topo.
  const antes = useRef(juntando);
  useEffect(() => {
    if (antes.current && !juntando) {
      window.scrollTo({ top: 0 });
      document.getElementById("momento")?.focus({ preventScroll: true });
    }
    antes.current = juntando;
  }, [juntando]);

  const passo = andamento.etapas.findIndex((e) => e.estado === "atual") + 1;
  const comum = { dados, portal, andamento, iniciais, resto, recebidos, total, contato };

  return (
    <PortalShell
      baixo
      topo={
        <Topo
          titulo={comNome(dados.primeiroNome, momento.titulo, !andamento.encerrado && passo > 0, andamento.bancos)}
          detalhe={momento.detalhe}
          vez={momento.vez}
          passo={passo}
          passos={andamento.etapas.length}
        />
      }
    >
      {juntando ? <Juntando token={token} {...comum} /> : <Acompanhando {...comum} />}
    </PortalShell>
  );
}

type Comum = {
  dados: DadosDaPagina;
  portal: Portal;
  andamento: Andamento;
  iniciais: BlocoPagina["grupos"][number]["itens"];
  resto: BlocoPagina[];
  recebidos: number;
  total: number;
  /** Telefone ou e-mail do cônjuge que ainda falta. */
  contato: BlocoPagina["grupos"][number]["itens"][number] | null;
};

/** "Ana, faltam 4 documentos…" (nome de banco no começo continua com maiúscula). */
function comNome(nome: string, titulo: string, usar: boolean, bancos: { nome: string }[]): string {
  if (!nome || !usar) return titulo;
  const nomeProprio = bancos.some((b) => titulo.startsWith(b.nome));
  return `${nome}, ${nomeProprio ? titulo : `${titulo.charAt(0).toLowerCase()}${titulo.slice(1)}`}`;
}

function useAtualizarAoVoltar(ocupado: boolean) {
  const router = useRouter();
  useEffect(() => {
    let saiu = 0;
    const mudou = () => {
      if (document.visibilityState === "hidden") saiu = Date.now();
      else if (saiu && !ocupado && Date.now() - saiu > ATUALIZAR_AO_VOLTAR_MS) router.refresh();
    };
    document.addEventListener("visibilitychange", mudou);
    return () => document.removeEventListener("visibilitychange", mudou);
  }, [ocupado, router]);
}

function useNaTela(alvo: RefObject<HTMLElement | null>): boolean {
  const [na, setNa] = useState(true);
  useEffect(() => {
    if (!alvo.current) return;
    const o = new IntersectionObserver(([e]) => setNa(e!.isIntersecting), { rootMargin: "0px 0px -80px 0px" });
    o.observe(alvo.current);
    return () => o.disconnect();
  }, [alvo]);
  return na;
}

function Topo({ titulo, detalhe, vez, passo, passos }: { titulo: string; detalhe: string; vez: string | null; passo: number; passos: number }) {
  return (
    <>
      {passo > 0 && (
        <div className="mb-4 sm:mb-5">
          <p className="font-semibold">
            {vez}
            <span className="font-medium text-blue-200">
              {" "}
              · Etapa {passo} de {passos}
            </span>
          </p>
          <div aria-hidden className="mt-2.5 flex max-w-xs gap-1.5">
            {Array.from({ length: passos }, (_, i) => (
              <span key={i} className={`h-1 flex-1 rounded-full ${i < passo - 1 ? "bg-white" : i === passo - 1 ? "bg-blue-400" : "bg-blue-900"}`} />
            ))}
          </div>
        </div>
      )}
      {/* 13vw: com a letra do aparelho em 200%, a palavra mais longa ainda cabe. */}
      <h1 id="momento" tabIndex={-1} className="text-[min(1.875rem,13vw)] leading-tight font-bold outline-none tracking-tight text-balance sm:text-4xl sm:leading-[1.15]">{titulo}</h1>
      <p className="mt-2.5 text-lg leading-relaxed text-pretty text-blue-100 sm:mt-3">{detalhe}</p>
    </>
  );
}

const PAGINA = "mx-auto max-w-6xl px-5 pt-7 sm:px-8 sm:pt-8";
const COLUNAS = "grid gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_20rem]";

// ── Enquanto falta documento ─────────────────────────────────────────────────

function Juntando({ token, dados, portal, andamento, iniciais, resto, recebidos, total, contato }: Comum & { token: string }) {
  const fila = useFila(iniciais, portal);
  const [verResto, setVerResto] = useState(false);
  const secao = useRef<HTMLElement>(null);
  const listaNaTela = useNaTela(secao);
  const { enviando, comErro, arquivos } = portal;
  const comecou = arquivos.length > 0 || enviando > 0 || comErro > 0;
  // Com um só faltando, mandar tudo de uma vez é mandar aquele. Contato não é arquivo.
  const mandarTudo = total - recebidos - (contato ? 1 : 0) > 1 || portal.envios.some((e) => e.item === CHAVE_OUTROS) || arquivos.some((a) => a.separando || a.semLugar);

  // Terminou de separar: abre o que ainda falta.
  const separava = useRef(false);
  const { automatico } = fila;
  useEffect(() => {
    if (separava.current && !portal.separando) automatico();
    separava.current = portal.separando > 0;
  }, [automatico, portal.separando]);

  return (
    <>
      <main className={`${PAGINA} ${comecou ? "pb-32" : "pb-16"} lg:pb-24`}>
        <div className={COLUNAS}>
          <div className="min-w-0">
            <section aria-labelledby="documentos-titulo" ref={secao}>
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6">
                <h2 id="documentos-titulo" className="text-2xl font-bold tracking-tight">
                  Seus documentos
                </h2>
                {recebidos > 0 && (
                  <p className="font-semibold tabular-nums">
                    {recebidos} de {total} recebidos
                  </p>
                )}
              </div>
              {mandarTudo && (
                <>
                  <MandarTudo portal={portal} onEscolheu={() => fila.abrir(null)} />
                  <p className="mt-7 mb-3 text-lg font-semibold">
                    {portal.separando || recebidos ? "A sua lista" : "Ou mande um por um"}
                  </p>
                </>
              )}
              <ListaDoPedido itens={iniciais} portal={portal} comHeloisa={dados.comHeloisa} fila={fila} registrar={fila.registrar} />
              <p className="mt-4 max-w-2xl leading-relaxed text-pretty text-charcoal-500">
                Você manda uma vez só, e eles servem para todos os bancos parceiros.
              </p>
              <Autorizacao />
            </section>

            <div className="mt-6">
              <PortalPerguntas token={token} perguntas={dados.perguntas} />
            </div>

            <Parada portal={portal} dados={dados} tudo={recebidos === total} />

            <Dobra
              titulo="Outros documentos e fotos"
              descricao="Podem ficar para depois. Alguns são opcionais."
              acao={verResto ? "Fechar" : "Ver a lista"}
              aberta={verResto}
              onAlternar={() => setVerResto((v) => !v)}
            >
              <ListaDoResto blocos={resto} portal={portal} comHeloisa={dados.comHeloisa} />
            </Dobra>
          </div>

          <aside className="space-y-14">
            <Caminho etapas={andamento.etapas} />
            <Ajuda consultor={dados.consultor} comHeloisa={dados.comHeloisa} />
          </aside>
        </div>
      </main>
      {comecou && <Barra portal={portal} recebidos={recebidos} total={total} onContinuar={fila.proximo && !listaNaTela ? () => fila.seguir(fila.proximo!.key) : null} />}
      <Recado portal={portal} recebidos={recebidos} total={total} />
    </>
  );
}

function Autorizacao() {
  return <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-pretty text-charcoal-500">{TEXTO_AUTORIZACAO}</p>;
}

/** Para quem vai parar: diz que está salvo e que dá para voltar. */
function Parada({ portal, dados, tudo }: { portal: Portal; dados: DadosDaPagina; tudo: boolean }) {
  const consultor = dados.consultor?.nome ?? null;
  const ajuda = !dados.comHeloisa && dados.consultor ? dados.consultor : { nome: "a Heloísa", numero: NUMERO_HELOISA };
  const { enviando, comErro, arquivos, terminou, terminar } = portal;
  if (enviando || comErro) {
    return (
      <p role="status" className="mt-8 max-w-2xl text-lg leading-relaxed">
        {enviando
          ? `Ainda estamos recebendo ${enviando === 1 ? "1 arquivo" : `${enviando} arquivos`}. Espere terminar antes de fechar a página.`
          : `${comErro === 1 ? "Um arquivo não foi enviado" : `${comErro} arquivos não foram enviados`}. Abra o documento com o recado em vermelho e toque em “Tentar de novo”. O resto já está salvo.`}
      </p>
    );
  }
  if (!arquivos.length) {
    return (
      <p className="mt-8 max-w-2xl leading-relaxed text-charcoal-500">
        Nada à mão agora? Pode voltar depois, por este mesmo link. Se ficou com dúvida,{" "}
        <a
          href={linkWhatsApp(ajuda.numero, "Olá! Estou na página da minha solicitação e fiquei com uma dúvida.")}
          target="_blank"
          rel="noopener noreferrer"
          className={`${BOTAO_TEXTO} whitespace-nowrap`}
        >
          fale com {ajuda.nome}
        </a>
        .
      </p>
    );
  }
  return (
    <section aria-labelledby="parada-titulo" className="mt-10">
      <h2 id="parada-titulo" className="text-xl font-bold tracking-tight">
        {terminou ? "Recebemos. Obrigado!" : tudo ? "Pode fechar a página" : "Vai parar por aqui?"}
      </h2>
      <p role="status" className="mt-1.5 max-w-2xl leading-relaxed text-charcoal-500">
        {terminou
          ? `${consultor ? `${consultor} e a nossa equipe já conseguem` : "A nossa equipe já consegue"} ver o que você enviou.${tudo ? "" : " Quando puder, mande o que falta por este mesmo link."}`
          : tudo
            ? "Está tudo salvo. Quando a conferência terminar, o próximo passo aparece aqui."
            : "Está tudo salvo. Você pode sair agora e completar depois, por este mesmo link."}
      </p>
      {!terminou && !tudo && (
        <button type="button" onClick={terminar} className={`mt-4 ${BOTAO_LINHA}`}>
          Terminei por agora
        </button>
      )}
    </section>
  );
}

/** Celular: o progresso sempre à vista, com o caminho de volta para o próximo. */
function Barra({ portal, recebidos, total, onContinuar }: { portal: Portal; recebidos: number; total: number; onContinuar: (() => void) | null }) {
  const { enviando, comErro } = portal;
  const caidos = portal.envios.filter((e) => e.estado === "erro" && e.repetir);
  const acao = enviando
    ? null
    : caidos.length
      ? { nome: "Tentar de novo", fazer: () => caidos.forEach((e) => portal.repetir(e.id)) }
      : onContinuar && { nome: "Continuar", fazer: onContinuar };
  // Quem anda pelo teclado não perde o foco atrás da barra.
  useEffect(() => {
    const html = document.documentElement;
    html.style.scrollPaddingBottom = "6rem";
    return () => {
      html.style.scrollPaddingBottom = "";
    };
  }, []);
  return (
    <div role="region" aria-label="Situação do envio" className="fixed inset-x-0 bottom-0 z-10 border-t border-ivory-subtle bg-white lg:hidden">
      <div aria-hidden className="h-1 bg-ivory-subtle">
        <div
          className="h-full bg-emerald-800 motion-safe:transition-[width] motion-safe:duration-500"
          style={{ width: `${(recebidos / Math.max(1, total)) * 100}%` }}
        />
      </div>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-8">
        <div>
          <p className="leading-snug font-bold tabular-nums">
            {recebidos} de {total} recebidos
          </p>
          <p className={`text-sm ${comErro && !enviando ? "font-semibold text-red-900" : "text-charcoal-500"}`}>{resumoDoEnvio(portal)}</p>
        </div>
        {acao && (
          <button
            type="button"
            onClick={acao.fazer}
            className={`min-h-11 shrink-0 cursor-pointer rounded-xl px-4 font-semibold whitespace-nowrap text-blue-700 hover:bg-blue-50 ${FOCO}`}
          >
            {acao.nome}
          </button>
        )}
      </div>
    </div>
  );
}

function resumoDoEnvio({ enviando, comErro, separando }: Portal): string {
  if (enviando) return `Enviando ${enviando === 1 ? "1 arquivo" : `${enviando} arquivos`}…`;
  if (comErro) return comErro === 1 ? "1 arquivo não foi enviado" : `${comErro} arquivos não foram enviados`;
  if (separando) return `Separando ${separando === 1 ? "1 arquivo" : `${separando} arquivos`}…`;
  return "Tudo salvo";
}

/** Para o leitor de tela: o resultado de cada envio. */
function Recado({ portal, recebidos, total }: { portal: Portal; recebidos: number; total: number }) {
  return (
    <p role="status" className="sr-only">
      {portal.enviando || !portal.arquivos.length ? "" : `${resumoDoEnvio(portal)}. ${recebidos} de ${total} documentos recebidos.`}
    </p>
  );
}

// ── Depois dos documentos ────────────────────────────────────────────────────

function Acompanhando({ dados, portal, andamento, iniciais, resto, recebidos, total, contato }: Comum) {
  const [verDocs, setVerDocs] = useState(false);
  const outros = resto.find((b) => b.id === "outros")?.grupos[0]?.itens[0];
  // Depois que foi aos bancos, o contato já foi usado no cadastro: fica só na lista.
  const pedeContato = !andamento.encerrado && !andamento.bancos.length && contato;
  const complemento = andamento.vezDoCliente && !pedeContato && outros;
  const semOutros = complemento ? resto.filter((b) => b.id !== "outros") : resto;
  const depois = resto.find((b) => b.id === "depois")?.grupos.flatMap((g) => g.itens) ?? [];
  const faltaDepois = depois.filter((i) => !portal.chegou(i) && !portal.recemChegados.has(i.key));
  const aberto = !andamento.encerrado && andamento.etapas.some((e) => e.estado === "atual");
  const numero = dados.comHeloisa ? NUMERO_HELOISA : (dados.consultor?.numero ?? NUMERO_HELOISA);
  const temProposta = andamento.bancos.some((b) => b.tom === "proposta");

  const blocos: BlocoPagina[] = [
    {
      id: "inicial",
      titulo: "Para a análise",
      descricao: recebidos === total ? "Estes já chegaram." : "Se tiver os que faltam, mande por aqui.",
      grupos: [{ titulo: null, itens: iniciais }],
    },
    ...semOutros,
  ];

  return (
    <>
      <main className={`${PAGINA} pb-16 lg:pb-24`}>
        <div className={COLUNAS}>
          <div className="min-w-0 space-y-14">
            {andamento.encerrado && (
              <a
                href={linkWhatsApp(numero, "Olá! Quero falar sobre a minha solicitação de crédito.")}
                target="_blank"
                rel="noopener noreferrer"
                className={BOTAO_CHEIO}
              >
                Falar pelo WhatsApp
              </a>
            )}
            {/* Chegou proposta: a conversa é com a pessoa, e é o próximo passo dele. */}
            {temProposta && !andamento.encerrado && (
              <a
                href={linkWhatsApp(dados.consultor?.numero ?? NUMERO_HELOISA, "Olá! Vi que chegou proposta para mim e quero conversar sobre ela.")}
                target="_blank"
                rel="noopener noreferrer"
                className={BOTAO_CHEIO}
              >
                {dados.consultor ? `Falar com ${dados.consultor.nome} sobre a proposta` : "Falar sobre a proposta"}
              </a>
            )}
            {complemento && (
              <section aria-labelledby="complemento-titulo">
                <h2 id="complemento-titulo" className="text-2xl font-bold tracking-tight">
                  Mandar o complemento
                </h2>
                <p className="mt-1.5 leading-relaxed text-charcoal-500">
                  Não sabe o que falta?{" "}
                  <a
                    href={linkWhatsApp(dados.consultor?.numero ?? NUMERO_HELOISA, "Olá! Qual documento falta na minha solicitação?")}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={BOTAO_TEXTO}
                  >
                    Pergunte para {dados.consultor?.nome ?? "a nossa equipe"}
                  </a>
                  .
                </p>
                <div className="-mx-5 mt-4 border-y border-ivory-subtle bg-white px-5 py-6 sm:mx-0 sm:rounded-2xl sm:border sm:px-7">
                  <EnvioDoItem
                    item={{ ...outros, descricao: "O documento que o banco pediu. Pode mandar mais de um arquivo." }}
                    portal={portal}
                    comHeloisa={dados.comHeloisa}
                    aoReceber={`Recebemos, obrigado! ${dados.consultor?.nome ?? "O consultor"} confere e segue com o banco. Se faltar mais alguma coisa, mande por aqui.`}
                  />
                </div>
                <Autorizacao />
              </section>
            )}
            {pedeContato && (
              <section aria-labelledby="contato-titulo">
                <h2 id="contato-titulo" className="text-2xl font-bold tracking-tight">
                  {pedeContato.rotulo}
                </h2>
                <div className="-mx-5 mt-4 border-y border-ivory-subtle bg-white px-5 py-6 sm:mx-0 sm:rounded-2xl sm:border sm:px-7">
                  <ContatoConjuge item={pedeContato} onSalvar={portal.salvarContato} botao={BOTAO_CHEIO} />
                </div>
              </section>
            )}
            <Bancos bancos={andamento.bancos} />
            {andamento.etapas.length > 0 && <Caminho etapas={andamento.etapas} />}
            <Dobra
              titulo="Seus documentos"
              descricao={
                aberto && recebidos === total && faltaDepois.length > 0
                  ? `Os ${total} para a análise já chegaram. Se quiser adiantar, estes podem vir agora: ${juntar(faltaDepois.map((i) => noMeio(i.rotulo)))}.`
                  : recebidos === total
                    ? `Os ${total} para a análise já chegaram.`
                    : `${recebidos} de ${total} recebidos.`
              }
              acao={verDocs ? "Fechar" : aberto ? "Ver ou mandar mais" : "Ver os documentos"}
              aberta={verDocs}
              onAlternar={() => setVerDocs((v) => !v)}
            >
              <ListaDoResto blocos={blocos} portal={portal} comHeloisa={dados.comHeloisa} />
              <Autorizacao />
            </Dobra>
          </div>
          <aside>
            <Ajuda consultor={dados.consultor} comHeloisa={dados.comHeloisa} semBotao={andamento.encerrado} />
          </aside>
        </div>
      </main>
      <Recado portal={portal} recebidos={recebidos} total={total} />
    </>
  );
}

/** "Seu RG" → "seu RG"; sigla no começo fica como está. */
const noMeio = (r: string) => (/^[A-Z]{2}/.test(r) ? r : r.charAt(0).toLowerCase() + r.slice(1));

/** Parte da página que recolhe: título, uma linha e o botão que abre. */
function Dobra({
  titulo,
  descricao,
  acao,
  aberta,
  onAlternar,
  children,
}: {
  titulo: string;
  descricao: string;
  acao: string;
  aberta: boolean;
  onAlternar: () => void;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby="dobra-titulo" className="mt-14 border-t border-charcoal-100 pt-7 first:mt-0">
      <div className="flex flex-col gap-x-8 gap-y-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 id="dobra-titulo" className="text-xl font-bold tracking-tight">
            {titulo}
          </h2>
          <p className="mt-1 max-w-xl leading-relaxed text-pretty text-charcoal-500">{descricao}</p>
        </div>
        <button type="button" aria-expanded={aberta} aria-controls="dobra-corpo" onClick={onAlternar} className={`${BOTAO_LINHA} sm:shrink-0`}>
          {acao}
        </button>
      </div>
      <div id="dobra-corpo" hidden={!aberta} className="mt-8">
        {aberta && children}
      </div>
    </section>
  );
}
