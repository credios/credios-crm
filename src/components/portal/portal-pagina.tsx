"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ArquivoDaPagina, DadosDaPagina } from "@/lib/portal/pagina";
import type { BlocoPagina, ItemPagina } from "@/lib/portal/checklist";

import { useEnvios } from "./envio";
import { FOCO } from "./estilos";
import { PortalItem } from "./portal-item";
import { PortalPerguntas } from "./portal-perguntas";
import { PortalShell } from "./portal-shell";
import { linkWhatsApp, numeroLegivel } from "./textos";

/** Depois do último envio, quando buscar o resultado da conferência. */
const CONFERIR_DEPOIS_MS = [45_000, 120_000];

export function PortalPagina({ token, dados }: { token: string; dados: DadosDaPagina }) {
  const router = useRouter();
  const [removidos, setRemovidos] = useState<ReadonlySet<string>>(new Set());
  const [terminou, setTerminou] = useState(false);
  const relogios = useRef<number[]>([]);

  const limpar = useCallback(() => {
    relogios.current.forEach((t) => window.clearTimeout(t));
    relogios.current = [];
  }, []);
  // Acabou de enviar: a conferência roda no servidor; a página busca o
  // resultado sozinha (ex.: "não deu para ler esta foto").
  const aoEsvaziar = useCallback(() => {
    limpar();
    relogios.current = CONFERIR_DEPOIS_MS.map((ms) => window.setTimeout(() => router.refresh(), ms));
  }, [limpar, router]);
  useEffect(() => limpar, [limpar]);

  const { envios, adicionar, repetir, descartar } = useEnvios(token, dados.agora, aoEsvaziar);
  const enviando = envios.filter((e) => e.estado === "enviando").length;
  const comErro = envios.filter((e) => e.estado === "erro").length;

  // Fechar a aba no meio de um envio perde o arquivo: o navegador avisa.
  useEffect(() => {
    if (!enviando) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [enviando]);

  // Guardados = os do servidor + os que acabaram de subir (até ele devolver).
  const arquivos = useMemo(() => {
    const vistos = new Set(dados.arquivos.map((a) => a.id));
    const novos = envios.flatMap((e): ArquivoDaPagina[] =>
      e.doc && !vistos.has(e.doc.id)
        ? [{ id: e.doc.id, item: e.item, nome: e.doc.nome, tamanho: e.doc.tamanho, removivel: true }]
        : [],
    );
    return [...dados.arquivos, ...novos].filter((a) => !removidos.has(a.id));
  }, [dados.arquivos, envios, removidos]);

  const doItem = (key: string) => arquivos.filter((a) => a.item === key);
  // Vale a conferência do servidor (`ok`); arquivo recém-chegado conta até ela rodar.
  const chegou = (i: ItemPagina) => i.dispensado || i.ok || (doItem(i.key).length > 0 && !i.aviso);

  const iniciais = dados.blocos.find((b) => b.id === "inicial")?.grupos.flatMap((g) => g.itens) ?? [];
  const recebidos = iniciais.filter(chegou).length;
  const faltam = iniciais.filter((i) => !chegou(i)).map((i) => i.rotulo);

  async function remover(a: ArquivoDaPagina): Promise<boolean> {
    const ok = await fetch(`/api/portal/${token}/upload?docId=${a.id}`, { method: "DELETE" })
      .then((r) => r.ok || r.status === 404)
      .catch(() => false);
    if (ok) {
      setRemovidos((s) => new Set(s).add(a.id));
      router.refresh();
    }
    return ok;
  }

  async function dispensar(key: string, valor: boolean): Promise<boolean> {
    const ok = await fetch(`/api/portal/${token}/perfil`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ naoDeclaraIr: key, valor }),
    })
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) router.refresh();
    return ok;
  }

  function terminar() {
    setTerminou(true);
    void fetch(`/api/portal/${token}/pronto`, { method: "POST" }).catch(() => {});
  }

  const situacao = enviando
    ? `Enviando ${enviando === 1 ? "1 arquivo" : `${enviando} arquivos`}…`
    : comErro
      ? `${comErro === 1 ? "1 arquivo não foi enviado" : `${comErro} arquivos não foram enviados`}`
      : arquivos.length
        ? `Tudo salvo · ${arquivos.length === 1 ? "1 arquivo" : `${arquivos.length} arquivos`}`
        : "Cada arquivo é salvo na hora";

  const andamento = (
    <Andamento recebidos={recebidos} total={iniciais.length} situacao={situacao} atencao={comErro > 0 && !enviando} />
  );

  return (
    <PortalShell
      topo={
        <>
          <h1 className="text-3xl leading-tight font-bold tracking-tight text-balance sm:text-5xl sm:leading-[1.1]">
            {dados.primeiroNome ? `${dados.primeiroNome}, envie` : "Envie"} os seus documentos por aqui
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-blue-100 sm:mt-5 sm:text-xl sm:leading-relaxed">
            Nada é obrigatório: mande o que tiver, na ordem que quiser. Fica tudo salvo na hora, e dá para continuar
            depois por este mesmo link.
          </p>
        </>
      }
    >
      <main className="mx-auto max-w-6xl px-5 pt-9 pb-36 sm:px-8 sm:pt-12 lg:pb-24">
        <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
          <div className="min-w-0">
            {dados.blocos.map((b) => (
              <Bloco
                key={b.id}
                bloco={b}
                antes={
                  b.id === "inicial" && <PortalPerguntas token={token} perguntas={dados.perguntas} />
                }
              >
                {(item) => (
                  <PortalItem
                    key={item.key}
                    item={item}
                    recebido={!item.dispensado && chegou(item)}
                    comoFotos={b.id === "fotos"}
                    arquivos={doItem(item.key)}
                    envios={envios.filter((e) => e.item === item.key)}
                    onEnviar={(files) => adicionar(item.key, files)}
                    onRepetir={repetir}
                    onDescartar={descartar}
                    onRemover={remover}
                    onDispensar={(v) => dispensar(item.key, v)}
                  />
                )}
              </Bloco>
            ))}

            <Fim
              terminou={terminou}
              nada={arquivos.length === 0 && !enviando && !comErro}
              enviando={enviando}
              comErro={comErro}
              faltam={faltam}
              consultor={dados.consultor?.nome ?? null}
              onTerminar={terminar}
            />
          </div>

          <aside className="mt-12 lg:mt-0">
            <div className="space-y-8 lg:sticky lg:top-8">
              <div className="hidden rounded-2xl border border-ivory-subtle bg-white p-6 lg:block">{andamento}</div>
              <Ajuda consultor={dados.consultor} />
            </div>
          </aside>
        </div>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-ivory-subtle bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto max-w-2xl">{andamento}</div>
      </div>
      <p role="status" className="sr-only">
        {enviando ? "" : situacao}
      </p>
    </PortalShell>
  );
}

function Andamento({ recebidos, total, situacao, atencao }: { recebidos: number; total: number; situacao: string; atencao: boolean }) {
  const completo = total > 0 && recebidos === total;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 lg:block">
        <p className="font-bold lg:text-lg">
          {completo ? "Pronto para começar" : `${recebidos} de ${total} para começar`}
        </p>
        <p className={`text-sm lg:mt-3 lg:text-base ${atencao ? "font-semibold text-red-900" : "text-charcoal-500"}`}>{situacao}</p>
      </div>
      <div
        role="progressbar"
        aria-label="Documentos para começar"
        aria-valuenow={recebidos}
        aria-valuemin={0}
        aria-valuemax={total}
        className="mt-2 flex gap-1 lg:mt-3"
      >
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-2 flex-1 rounded-full ${i < recebidos ? "bg-emerald-800" : "bg-ivory-subtle"}`} />
        ))}
      </div>
    </div>
  );
}

function Bloco({
  bloco,
  antes,
  children,
}: {
  bloco: BlocoPagina;
  antes?: React.ReactNode;
  children: (i: ItemPagina) => React.ReactNode;
}) {
  const id = `bloco-${bloco.id}`;
  return (
    <section aria-labelledby={id} className="mt-12 first:mt-0">
      <h2 id={id} className="text-2xl font-bold tracking-tight">
        {bloco.titulo}
      </h2>
      <p className="mt-1.5 max-w-2xl leading-relaxed text-charcoal-500">{bloco.descricao}</p>
      {antes}
      <div className="mt-5 overflow-hidden rounded-2xl border border-ivory-subtle bg-white">
        {bloco.grupos.map((g, i) => (
          <div key={g.titulo ?? i} className={i ? "border-t border-ivory-subtle" : ""}>
            {g.titulo ? (
              <h3 className="border-b border-ivory-subtle bg-ivory-base/60 px-5 py-3 font-semibold text-charcoal-500 sm:px-7">
                {g.titulo}
              </h3>
            ) : (
              <h3 className="sr-only">{bloco.titulo}</h3>
            )}
            <ul className="divide-y divide-ivory-subtle">{g.itens.map(children)}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function Fim({
  terminou,
  nada,
  enviando,
  comErro,
  faltam,
  consultor,
  onTerminar,
}: {
  terminou: boolean;
  nada: boolean;
  enviando: number;
  comErro: number;
  faltam: string[];
  consultor: string | null;
  onTerminar: () => void;
}) {
  if (enviando || comErro) {
    return (
      <section aria-labelledby="fim-titulo" className="mt-10 rounded-2xl bg-blue-950 px-6 py-8 text-white sm:px-8">
        <h2 id="fim-titulo" className="text-2xl font-bold tracking-tight">
          {enviando ? "Só mais um instante" : comErro === 1 ? "Um arquivo não foi enviado" : `${comErro} arquivos não foram enviados`}
        </h2>
        <p role="status" className="mt-3 max-w-xl text-lg leading-relaxed text-blue-100">
          {enviando
            ? `Ainda ${enviando === 1 ? "estamos recebendo 1 arquivo" : `estamos recebendo ${enviando} arquivos`}. Espere terminar antes de fechar a página.`
            : comErro === 1
              ? "Procure na lista acima o arquivo com o recado em vermelho. O resto já está salvo."
              : "Procure na lista acima os arquivos com o recado em vermelho. O resto já está salvo."}
        </p>
      </section>
    );
  }
  const quem = consultor ? `${consultor} e a nossa equipe já conseguem` : "A nossa equipe já consegue";
  return (
    <section aria-labelledby="fim-titulo" className="mt-10 rounded-2xl bg-blue-950 px-6 py-8 text-white sm:px-8">
      <h2 id="fim-titulo" className="text-2xl font-bold tracking-tight">
        {terminou && !nada ? "Recebemos. Obrigado!" : "Mandou o que tinha?"}
      </h2>
      <p role="status" className="mt-3 max-w-xl text-lg leading-relaxed text-blue-100">
        {nada
          ? "Pode fechar a página e voltar quando estiver com os documentos à mão. O link continua o mesmo."
          : terminou
            ? `${quem} ver o que você enviou. ${
                faltam.length
                  ? "Quando puder, mande também por este mesmo link:"
                  : "Temos tudo que a análise precisa para começar."
              }`
            : "Está tudo salvo. Você pode fechar a página agora e completar depois, por este mesmo link."}
      </p>
      {!nada && terminou && faltam.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-lg text-blue-100 sm:columns-2 sm:gap-10">
          {faltam.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
      {!nada && !terminou && (
        <button
          type="button"
          onClick={onTerminar}
          className={`mt-6 min-h-13 cursor-pointer rounded-xl bg-white px-6 text-lg font-semibold text-blue-950 hover:bg-blue-50 ${FOCO} focus-visible:outline-white`}
        >
          Terminei por agora
        </button>
      )}
    </section>
  );
}

function Ajuda({ consultor }: { consultor: DadosDaPagina["consultor"] }) {
  return (
    <div className="space-y-8 leading-relaxed text-charcoal-500">
      <section>
        <h2 className="text-lg font-bold text-blue-950">Ficou com dúvida?</h2>
        <p className="mt-1.5">
          {consultor
            ? `Quem cuida do seu pedido é ${consultor.nome}. O WhatsApp de trabalho é o ${numeroLegivel(consultor.numero)}.`
            : "Fale com a gente pelo WhatsApp (47) 2017-1026."}
        </p>
        <a
          href={linkWhatsApp(
            consultor?.numero ?? "554720171026",
            "Olá! Estou enviando os meus documentos e fiquei com uma dúvida.",
          )}
          target="_blank"
          rel="noopener noreferrer"
          className={`mt-3 inline-flex min-h-12 items-center rounded-xl border-2 border-charcoal-200 bg-white px-5 font-semibold text-blue-700 hover:border-blue-700 ${FOCO}`}
        >
          Perguntar pelo WhatsApp
        </a>
      </section>
      <section>
        <h2 className="text-lg font-bold text-blue-950">Para a foto ficar boa</h2>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          <li>Apoie a folha na mesa e mostre os quatro cantos.</li>
          <li>Prefira a luz do dia, sem flash.</li>
          <li>Tire uma foto por página.</li>
        </ul>
      </section>
      <section>
        <h2 className="text-lg font-bold text-blue-950">Quem vê os seus documentos</h2>
        <p className="mt-1.5">
          Só a equipe da Credios e as instituições que analisam o seu pedido. O que você mandou por aqui, você também
          pode remover por aqui.
        </p>
      </section>
    </div>
  );
}
