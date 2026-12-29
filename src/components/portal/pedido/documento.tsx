"use client";

import { useId, useRef, useState } from "react";

import type { ItemPagina } from "@/lib/portal/checklist";
import type { ArquivoDaPagina } from "@/lib/portal/pagina";
import { costumaSerPapel, ondeEncontrar, temVerso } from "@/lib/portal/ajuda";

import { ContatoConjuge } from "../contato-conjuge";
import type { Envio } from "../envio";
import { BOTAO_TEXTO, FOCO } from "../estilos";
import { ACEITOS, Barra, Fotos, oQueCabe, Remover } from "../portal-item";
import { NUMERO_HELOISA, linkWhatsApp, tamanhoLegivel } from "../textos";
import type { Portal } from "../use-portal";
import { Abrir, Cadeado, Camera, Marca, Pasta } from "./icones";

const BOTAO = `inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl px-5 py-3 text-lg leading-snug font-semibold sm:w-auto sm:px-7 ${FOCO}`;
export const BOTAO_CHEIO = `${BOTAO} bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800`;
export const BOTAO_LINHA = `${BOTAO} border-2 border-charcoal-200 bg-white text-blue-700 hover:border-blue-700`;

export type Situacao = {
  tom: "ok" | "atencao" | "erro" | "falta";
  /** Vazio = ainda falta: a marca vazia já diz, sem repetir a palavra seis vezes. */
  texto: string;
};

/** Em que pé está o documento, para a linha fechada da lista. */
export function situacaoDoItem(item: ItemPagina, portal: Portal, adiado = false): Situacao {
  const envios = portal.envios.filter((e) => e.item === item.key);
  const subindo = envios.filter((e) => e.estado === "enviando");
  if (subindo.length) {
    const media = Math.round(subindo.reduce((s, e) => s + e.progresso, 0) / subindo.length);
    return { tom: "falta", texto: `Enviando, ${media}%` };
  }
  if (envios.some((e) => e.estado === "erro")) return { tom: "erro", texto: "Não foi enviado" };
  if (item.dispensado) return { tom: "ok", texto: "Não precisa" };
  const novo = portal.recemChegados.has(item.key);
  if (item.aviso && !novo) return { tom: "atencao", texto: "Precisa de atenção" };
  if (novo || portal.chegou(item)) return { tom: "ok", texto: "Recebido" };
  return { tom: "falta", texto: adiado ? "Ficou para depois" : "" };
}

type Props = {
  item: ItemPagina;
  portal: Portal;
  comHeloisa: boolean;
  /** Nome do próximo da fila; sem ele, o botão "Próximo" não aparece. */
  proximo?: string | null;
  onProximo?: () => void;
  /** "Mandar este depois": segue para o próximo sem enviar. */
  onDepois?: () => void;
  onMexeu?: () => void;
  comoFotos?: boolean;
  /**
   * Complemento de um banco: arquivo antigo no mesmo lugar não conta como
   * resposta. Só o que for mandado agora troca o pedido por este recado.
   */
  aoReceber?: string;
};

/** Um documento da lista: a linha com a situação e, aberto, o envio. */
export function Documento({
  aberto,
  onAlternar,
  adiado,
  linha,
  ...p
}: Props & { aberto: boolean; onAlternar: () => void; adiado?: boolean; linha?: (el: HTMLElement | null) => void }) {
  const { item, portal } = p;
  const painel = useId();
  const { tom, texto } = situacaoDoItem(item, portal, adiado);
  const cor = tom === "atencao" ? "font-semibold text-amber-900" : tom === "erro" ? "font-semibold text-red-900" : "text-charcoal-500";
  return (
    <li ref={linha} className="scroll-mt-4">
      <h3>
        <button
          type="button"
          aria-expanded={aberto}
          aria-controls={painel}
          onClick={onAlternar}
          className={`flex min-h-16 w-full cursor-pointer items-center gap-3.5 px-5 py-3.5 text-left sm:px-7 ${aberto ? "" : "hover:bg-ivory-base/70"} ${FOCO} focus-visible:-outline-offset-3`}
        >
          <Marca tom={tom} nova={portal.recemChegados.has(item.key)} />
          <span className="flex min-w-0 flex-1 flex-col gap-x-4 sm:flex-row sm:items-baseline sm:justify-between">
            <span className={`leading-snug text-balance ${aberto ? "text-xl font-bold tracking-tight" : "text-lg font-semibold"}`}>
              {item.rotulo}
            </span>
            {texto && <span className={`text-base tabular-nums ${cor}`}>{texto}</span>}
          </span>
          <Abrir aberto={aberto} />
        </button>
      </h3>
      <div id={painel} hidden={!aberto} className="px-5 pb-7 sm:pr-7 sm:pl-17">
        {aberto && (item.contato ? <ContatoDoItem {...p} /> : <EnvioDoItem {...p} />)}
      </div>
    </li>
  );
}

/** Telefone e e-mail do cônjuge: o cliente escreve, sem arquivo. */
function ContatoDoItem({ item, portal, proximo, onProximo, onDepois, onMexeu }: Props) {
  return (
    <>
      {!item.ok && <p className="mb-5 max-w-xl text-lg leading-relaxed text-pretty text-charcoal-500">{item.descricao}</p>}
      <ContatoConjuge
        item={item}
        botao={BOTAO_CHEIO}
        onSalvar={(contato) => {
          // Fica aberto depois de salvar, com o botão do próximo à mão.
          onMexeu?.();
          return portal.salvarContato(contato);
        }}
      />
      {item.ok && proximo && onProximo && (
        <button type="button" onClick={onProximo} className={`mt-5 ${BOTAO_CHEIO}`}>
          <span className="text-balance">Próximo: {proximo}</span>
        </button>
      )}
      {!item.ok && onDepois && (
        <button type="button" className={`mt-4 ${ACAO}`} onClick={onDepois}>
          Mandar este depois
        </button>
      )}
    </>
  );
}

/** O envio de um documento, com tudo que ajuda a mandar. */
export function EnvioDoItem({ item, portal, comHeloisa, proximo, onProximo, onDepois, onMexeu, comoFotos, aoReceber }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const pasta = useRef<HTMLInputElement>(null);
  const [recado, setRecado] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [sobre, setSobre] = useState(false);
  const [ultima, setUltima] = useState<"camera" | "pasta">("pasta");

  const arquivos = portal.doItem(item.key);
  const envios = portal.envios.filter((e) => e.item === item.key);
  const pendentes = envios.filter((e) => e.estado !== "pronto");
  const subindo = pendentes.some((e) => e.estado === "enviando");
  const erros = pendentes.filter((e) => e.estado === "erro");
  const falhou = !subindo && erros.length > 0;
  const repetiveis = erros.filter((e) => e.repetir);
  const total = arquivos.length + pendentes.length;
  const cheio = total >= item.maxArquivos;
  const novo = portal.recemChegados.has(item.key);
  const aviso = novo ? null : item.aviso;
  const mandouAgora = envios.some((e) => e.doc && arquivos.some((a) => a.id === e.doc?.id));
  const recebido = !aviso && !item.dispensado && (aoReceber ? mandouAgora : novo || portal.chegou(item));
  const papel = costumaSerPapel(item.key);
  const onde = ondeEncontrar(item.key);
  const previas = new Map(envios.flatMap((e) => (e.doc && e.previa ? [[e.doc.id, e.previa] as const] : [])));

  function escolher(lista: FileList | null, de: "camera" | "pasta") {
    const files = Array.from(lista ?? []);
    if (!files.length) return;
    const { cabem, recado: sobra } = oQueCabe(files, item.maxArquivos, total);
    setRecado(sobra);
    setUltima(de);
    onMexeu?.();
    if (cabem.length) portal.adicionar(item.key, cabem);
  }

  async function dispensar(valor: boolean) {
    setOcupado(true);
    onMexeu?.();
    const ok = await portal.dispensar(item.key, valor);
    setRecado(ok ? "" : "Não conseguimos salvar agora. Tente de novo.");
    setOcupado(false);
    if (ok) focar();
  }

  // O botão tocado some da tela: o foco fica no documento, não volta ao início.
  const focar = () => caixa.current?.focus({ preventScroll: true });
  const repetir = (id: string) => {
    portal.repetir(id);
    focar();
  };
  const repetirTodos = () => repetiveis.forEach((e) => repetir(e.id));
  const descartar = (id: string) => {
    portal.descartar(id);
    focar();
  };
  const remover: Portal["remover"] = async (a) => {
    const ok = await portal.remover(a);
    if (ok) focar();
    return ok;
  };

  const abrir = (de: "camera" | "pasta") => (de === "camera" ? camera : pasta).current?.click();
  // Só dá para saber quando é foto recém-tirada: um PDF já traz os dois lados.
  const faltaVerso = temVerso(item.key) && arquivos.length === 1 && previas.size === 1 && !pendentes.length;
  const ultimo = mandouAgora && !!onProximo && !proximo;
  const nota = aoReceber ?? (faltaVerso
    ? "Agora falta o verso. Se a foto já mostra os dois lados, pode seguir."
    : ultimo
      ? "Este era o último da lista. Obrigado! Agora conferimos cada arquivo. Se algum precisar vir de novo, ele aparece aqui."
      : total
        ? null
        : "Já recebemos este documento.");

  return (
    <div
      ref={caixa}
      role="group"
      aria-label={item.rotulo}
      tabIndex={-1}
      onDragOver={(e) => {
        e.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSobre(false);
        if (!item.dispensado) escolher(e.dataTransfer.files, "pasta");
      }}
      className={`outline-none motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in-0 ${sobre ? "rounded-xl outline-3 outline-offset-8 outline-blue-300 outline-dashed" : ""}`}
    >
      {item.dispensado ? (
        <p className="max-w-xl leading-relaxed text-charcoal-500">
          Tudo bem, seguimos sem a declaração.{" "}
          <button type="button" disabled={ocupado} className={BOTAO_TEXTO} onClick={() => void dispensar(false)}>
            Desfazer
          </button>
        </p>
      ) : aviso ? (
        <p className="max-w-xl text-lg leading-relaxed text-pretty text-amber-950">{aviso}</p>
      ) : recebido ? (
        nota && <p className="max-w-xl text-lg leading-relaxed text-pretty text-charcoal-500">{nota}</p>
      ) : (
        <p className="max-w-xl text-lg leading-relaxed text-pretty text-charcoal-500">{item.descricao}</p>
      )}

      {comoFotos ? (
        <Fotos
          item={item}
          arquivos={arquivos}
          envios={envios}
          emAndamento={pendentes}
          onRemover={remover}
          onRepetir={repetir}
          onDescartar={descartar}
        />
      ) : (
        total > 0 && (
          <ul className="mt-3 divide-y divide-ivory-subtle border-y border-ivory-subtle" aria-label={`Arquivos de ${item.rotulo}`}>
            {arquivos.map((a) => (
              <Guardado key={a.id} arquivo={a} previa={previas.get(a.id)} onRemover={remover} />
            ))}
            {pendentes.map((e) => (
              <Subindo key={e.id} envio={e} onDescartar={descartar} />
            ))}
          </ul>
        )
      )}

      <p role="status" className={recado ? "mt-3 text-charcoal-500" : "sr-only"}>
        {recado}
      </p>

      {falhou ? (
        // Um pedido por vez: tentar de novo ou, se este arquivo não serve, mandar outro.
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {repetiveis.length > 0 && (
            <button type="button" onClick={repetirTodos} className={BOTAO_CHEIO}>
              {repetiveis.length === 1 ? "Tentar de novo" : `Tentar de novo os ${repetiveis.length} arquivos`}
            </button>
          )}
          {!cheio && (
            <button type="button" onClick={() => abrir("pasta")} className={repetiveis.length ? BOTAO_LINHA : BOTAO_CHEIO}>
              Mandar outro arquivo
            </button>
          )}
        </div>
      ) : recebido || subindo || item.dispensado ? (
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {faltaVerso && !subindo && (
            <button type="button" onClick={() => abrir(ultima)} className={BOTAO_CHEIO}>
              <Camera /> Mandar o verso
            </button>
          )}
          {proximo && onProximo && !subindo && (
            <button type="button" onClick={onProximo} className={faltaVerso ? BOTAO_LINHA : BOTAO_CHEIO}>
              <span className="text-balance">Próximo: {proximo}</span>
            </button>
          )}
          {!cheio && !item.dispensado && !faltaVerso && (
            <button type="button" onClick={() => abrir(ultima)} className={BOTAO_LINHA}>
              {comoFotos ? "Mandar mais fotos" : "Mandar mais"}
            </button>
          )}
        </div>
      ) : (
        !cheio && (
          <>
            {/* Tela de toque: a câmera a um toque. No computador, só a escolha do arquivo. */}
            <div className="mt-5 hidden flex-col gap-3 sm:flex-row pointer-coarse:flex">
              <button
                type="button"
                onClick={() => abrir("camera")}
                className={papel ? BOTAO_CHEIO : `${BOTAO_LINHA} order-2`}
              >
                <Camera /> {aviso ? "Tirar outra foto" : "Tirar foto"}
              </button>
              <button type="button" onClick={() => abrir("pasta")} className={papel ? BOTAO_LINHA : BOTAO_CHEIO}>
                <Pasta /> {comoFotos ? "Escolher fotos" : "Escolher arquivo"}
              </button>
            </div>
            <div className="mt-5 flex items-center gap-4 pointer-coarse:hidden">
              <button type="button" onClick={() => abrir("pasta")} className={BOTAO_CHEIO}>
                <Pasta /> {comoFotos ? "Escolher fotos" : "Escolher arquivo"}
              </button>
              <span className="text-charcoal-500">ou arraste para cá</span>
            </div>
            {/* O receio é maior no primeiro envio; depois, a frase só ocuparia lugar. */}
            {!portal.arquivos.length && (
              <p className="mt-4 flex max-w-xl gap-2 leading-snug text-charcoal-500">
                <Cadeado /> Só quem analisa a sua solicitação vê. Você pode remover depois.
              </p>
            )}
            {papel && !comoFotos && (
              <p className="mt-3 max-w-xl leading-relaxed text-pretty text-charcoal-500 not-pointer-coarse:hidden">
                Para a foto ficar boa, apoie na mesa, com luz, e mostre os quatro cantos.
              </p>
            )}
          </>
        )
      )}

      {!recebido && !item.dispensado && !pendentes.length && (
        <div className="mt-4 flex flex-col items-start gap-x-7 sm:flex-row sm:flex-wrap">
          {onde && <Onde texto={onde.texto} site={onde.site} rotulo={item.rotulo} comHeloisa={comHeloisa} />}
          {item.podeDispensar && total === 0 && (
            <button type="button" disabled={ocupado} className={ACAO} onClick={() => void dispensar(true)}>
              {item.key === "irpf" ? "Não declaro Imposto de Renda" : "Meu cônjuge não declara Imposto de Renda"}
            </button>
          )}
          {onDepois && total === 0 && (
            <button type="button" className={ACAO} onClick={onDepois}>
              Mandar este depois
            </button>
          )}
        </div>
      )}

      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        tabIndex={-1}
        className="sr-only"
        aria-label={`Tirar foto: ${item.rotulo}`}
        onChange={(e) => {
          escolher(e.target.files, "camera");
          e.target.value = "";
        }}
      />
      <input
        ref={pasta}
        type="file"
        accept={ACEITOS}
        multiple
        tabIndex={-1}
        className="sr-only"
        aria-label={`Escolher arquivo: ${item.rotulo}`}
        onChange={(e) => {
          escolher(e.target.files, "pasta");
          e.target.value = "";
        }}
      />
    </div>
  );
}

/** Ação em texto, com 44 px de toque. */
const ACAO = `min-h-11 cursor-pointer rounded-md text-left font-semibold text-blue-700 underline decoration-blue-300 underline-offset-4 hover:decoration-blue-700 ${FOCO}`;

/** "Onde encontro?": a explicação aparece no lugar, sem tirar a pessoa da página. */
function Onde({ texto, site, rotulo, comHeloisa }: { texto: string; site?: { nome: string; url: string }; rotulo: string; comHeloisa: boolean }) {
  const [aberto, setAberto] = useState(false);
  const id = useId();
  return (
    <div className={aberto ? "w-full sm:order-last" : ""}>
      <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto((v) => !v)} className={ACAO}>
        Onde encontro?
      </button>
      <div id={id} hidden={!aberto} className="max-w-xl pt-1 pb-3 leading-relaxed text-charcoal-500">
        <p>{texto}</p>
        <p className="mt-1 flex flex-col items-start gap-x-7 sm:flex-row">
          {site && (
            <a href={site.url} target="_blank" rel="noopener noreferrer" className={`${ACAO} inline-flex items-center`}>
              {site.nome}
            </a>
          )}
          {comHeloisa && (
            <a
              href={linkWhatsApp(NUMERO_HELOISA, `Oi, Heloísa! Preciso de ajuda com um documento: ${rotulo}.`)}
              target="_blank"
              rel="noopener noreferrer"
              className={`${ACAO} inline-flex items-center`}
            >
              Pedir ajuda para a Heloísa
            </a>
          )}
        </p>
      </div>
    </div>
  );
}

function Miniatura({ previa, nome }: { previa?: string; nome: string }) {
  // Foto que o navegador não abre (HEIC no Android) cai na etiqueta do tipo.
  const [quebrou, setQuebrou] = useState(false);
  if (previa && !quebrou) {
    // Miniatura local (object URL): não passa pelo otimizador do Next.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={previa} alt="" onError={() => setQuebrou(true)} className="size-12 shrink-0 rounded-md bg-ivory-muted object-cover" />;
  }
  const ext = /\.([a-z0-9]{2,4})$/i.exec(nome)?.[1]?.toUpperCase() ?? "";
  return (
    <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-md bg-ivory-muted text-xs font-bold text-charcoal-500">
      {ext === "JPEG" ? "JPG" : ext}
    </span>
  );
}

export function Guardado({
  arquivo,
  previa,
  nota,
  onRemover,
}: {
  arquivo: ArquivoDaPagina;
  previa?: string;
  /** O que houve com este arquivo, no lugar do tamanho. */
  nota?: string;
  onRemover: Portal["remover"];
}) {
  const [passo, setPasso] = useState<"nada" | "confirmar" | "removendo" | "erro">("nada");
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-1 py-2.5">
      <Miniatura previa={previa} nome={arquivo.nome} />
      <span className="min-w-0 flex-1 basis-32">
        <span className="block truncate font-medium">{arquivo.nome}</span>
        {nota && <span className="block leading-snug text-pretty text-amber-950">{nota}</span>}
        {!nota && arquivo.tamanho > 0 && <span className="block text-sm text-charcoal-500 tabular-nums">{tamanhoLegivel(arquivo.tamanho)}</span>}
      </span>
      {arquivo.removivel && (
        <Remover
          passo={passo}
          nome={arquivo.nome}
          onPasso={setPasso}
          onConfirmar={async () => {
            setPasso("removendo");
            if (!(await onRemover(arquivo))) setPasso("erro");
          }}
        />
      )}
    </li>
  );
}

export function Subindo({ envio, onDescartar }: { envio: Envio; onDescartar: (id: string) => void }) {
  const erro = envio.estado === "erro";
  return (
    <li className="py-3">
      <div className="flex items-center gap-3.5">
        <Miniatura previa={envio.previa} nome={envio.nome} />
        <div className="min-w-0 flex-1">
          <p className="flex gap-4">
            <span className="min-w-0 flex-1 truncate font-medium">{envio.nome}</span>
            {!erro && <span className="text-charcoal-500 tabular-nums">{envio.progresso}%</span>}
          </p>
          {!erro && <Barra valor={envio.progresso} rotulo={`Enviando ${envio.nome}`} />}
        </div>
      </div>
      {erro && (
        <div className="mt-2">
          <p role="alert" className="leading-relaxed text-red-900">
            {envio.erro}
          </p>
          <button type="button" className={ACAO} onClick={() => onDescartar(envio.id)}>
            Tirar da lista
          </button>
        </div>
      )}
    </li>
  );
}
