import type { Andamento, BancoAndamento, EtapaAndamento } from "@/lib/piloto/andamento";

const DIA = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
const dia = (iso: string) => DIA.format(new Date(iso));

/** O caminho inteiro do pedido: o que já passou, onde está e o que vem depois. */
export function Caminho({ etapas }: { etapas: EtapaAndamento[] }) {
  return (
    <section aria-labelledby="caminho-titulo" id="caminho" className="scroll-mt-6">
      <h2 id="caminho-titulo" className="text-2xl font-bold tracking-tight">
        O caminho da sua solicitação
      </h2>
      <ol className="mt-5">
        {etapas.map((e, i) => (
          <li key={e.id} aria-current={e.estado === "atual" ? "step" : undefined} className="relative flex gap-4 pb-6 last:pb-0">
            {i < etapas.length - 1 && (
              <span
                aria-hidden
                className={`absolute top-7 bottom-0 left-[0.8125rem] w-0.5 -translate-x-1/2 ${e.estado === "feita" ? "bg-emerald-800" : "bg-charcoal-100"}`}
              />
            )}
            <Ponto estado={e.estado} />
            <div className="min-w-0 flex-1 pt-0.5">
              <h3 className={`leading-snug ${e.estado === "atual" ? "text-lg font-bold" : e.estado === "feita" ? "font-semibold" : "font-semibold text-charcoal-500"}`}>
                {e.titulo}
                <span className="sr-only">
                  {e.estado === "feita" ? " (concluída)" : e.estado === "atual" ? " (etapa atual)" : " (ainda vem)"}
                </span>
              </h3>
              {/* O que já passou mostra a data; o resto explica o que acontece. */}
              <p className="mt-0.5 leading-relaxed text-pretty text-charcoal-500">
                {e.estado === "feita" ? (e.em ? dia(e.em) : "Concluída") : e.detalhe}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Ponto({ estado }: { estado: EtapaAndamento["estado"] }) {
  return (
    <svg viewBox="0 0 28 28" className="size-6.5 shrink-0" fill="none" aria-hidden>
      {estado === "feita" ? (
        <>
          <circle cx="14" cy="14" r="14" className="fill-emerald-800" />
          <path d="m8 14.5 4 4 8-8.5" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <circle cx="14" cy="14" r="12.75" strokeWidth="2.5" className={estado === "atual" ? "stroke-blue-700" : "stroke-charcoal-100"} />
          {estado === "atual" && <circle cx="14" cy="14" r="6" className="fill-blue-700" />}
        </>
      )}
    </svg>
  );
}

const ORDEM: Record<BancoAndamento["tom"], number> = { atencao: 0, proposta: 1, andamento: 2, concluida: 3 };
const COR: Record<BancoAndamento["tom"], string> = {
  atencao: "text-amber-900",
  proposta: "text-emerald-900",
  andamento: "text-blue-700",
  concluida: "text-charcoal-500",
};

/** Um banco por linha. Primeiro o que pede algo do cliente ou traz novidade. */
export function Bancos({ bancos }: { bancos: Andamento["bancos"] }) {
  if (!bancos.length) return null;
  return (
    <section aria-labelledby="bancos-titulo">
      <h2 id="bancos-titulo" className="text-2xl font-bold tracking-tight">
        {bancos.length === 1 ? "A solicitação no banco" : "A solicitação em cada banco"}
      </h2>
      <ul className="-mx-5 mt-4 divide-y divide-ivory-subtle border-y border-ivory-subtle bg-white sm:mx-0 sm:rounded-2xl sm:border">
        {[...bancos]
          .sort((a, b) => ORDEM[a.tom] - ORDEM[b.tom])
          .map((b) => (
            <li key={`${b.nome}-${b.em}`} className="px-5 py-5 sm:px-7">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6">
                <h3 className="text-xl font-bold tracking-tight">{b.nome}</h3>
                <p className="text-charcoal-500">
                  <span className="sr-only">Atualizado em </span>
                  {dia(b.em)}
                </p>
              </div>
              <p className={`mt-1 text-lg font-semibold ${COR[b.tom]}`}>{b.situacao}</p>
              {b.detalhe && <p className="mt-0.5 leading-relaxed text-charcoal-500">{b.detalhe}</p>}
            </li>
          ))}
      </ul>
    </section>
  );
}
