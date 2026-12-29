"use client";

import type { BlocoPagina, ItemPagina } from "@/lib/portal/checklist";
import type { DadosDaPagina } from "@/lib/portal/pagina";

import { FOCO } from "./estilos";
import { PortalPedido } from "./pedido/portal-pedido";
import { PortalContato, PortalItem } from "./portal-item";
import { PortalPerguntas } from "./portal-perguntas";
import { PortalShell } from "./portal-shell";
import { linkWhatsApp, numeroLegivel } from "./textos";
import { usePortal } from "./use-portal";

/** Quem escolheu a Heloísa acompanha o pedido aqui; os outros só mandam os documentos. */
export function PortalPagina({ token, dados }: { token: string; dados: DadosDaPagina }) {
  return dados.andamento ? (
    <PortalPedido token={token} dados={dados} andamento={dados.andamento} />
  ) : (
    <PortalDocumentos token={token} dados={dados} />
  );
}

function PortalDocumentos({ token, dados }: { token: string; dados: DadosDaPagina }) {
  const portal = usePortal(token, dados);
  const { envios, adicionar, repetir, descartar, enviando, comErro, arquivos, doItem, chegou } = portal;
  const { remover, dispensar, terminou, terminar } = portal;

  const iniciais = dados.blocos.find((b) => b.id === "inicial")?.grupos.flatMap((g) => g.itens) ?? [];
  const recebidos = iniciais.filter(chegou).length;
  const faltam = iniciais.filter((i) => !chegou(i)).map((i) => i.rotulo);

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
                {(item) => item.contato ? (
                  <PortalContato key={item.key} item={item} onSalvar={portal.salvarContato} />
                ) : (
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
            ? `Quem cuida da sua solicitação é ${consultor.nome}. O WhatsApp de trabalho é o ${numeroLegivel(consultor.numero)}.`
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
          Só a equipe da Credios e as instituições que analisam a sua solicitação. O que você mandou por aqui, você também
          pode remover por aqui.
        </p>
      </section>
    </div>
  );
}
