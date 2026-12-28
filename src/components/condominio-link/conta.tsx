import type { EscolhaCondominio, LinhaCondominio } from "@/lib/condominio/simulacao";
import { resumo, SEM_IOF, SOBRE_O_CET } from "@/lib/condominio/textos";

import { PAINEL, semQuebra } from "./estilos";

/** O detalhe do prazo escolhido: um extrato, com a observação de cada linha. */
export function Conta({ escolha, linha }: { escolha: EscolhaCondominio; linha: LinhaCondominio }) {
  return (
    <section aria-labelledby="conta">
      <h2 id="conta" className="text-xl font-bold tracking-tight">
        {semQuebra(`A conta completa em ${linha.meses} ${linha.meses === 1 ? "mês" : "meses"}`)}
      </h2>
      <div className={`@container mt-4 ${PAINEL}`}>
        <dl className="divide-y divide-ivory-subtle">
          {resumo(escolha, linha).map((i) => (
            <div
              key={i.id}
              className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 py-3.5 sm:px-7 @xl:grid @xl:grid-cols-[1fr_auto_9.5rem]"
            >
              <dt className="text-charcoal-500">{i.rotulo}</dt>
              <dd className={`ml-auto text-right text-lg leading-snug font-bold tabular-nums @xl:order-last ${i.nota ? "" : "@xl:col-span-2"}`}>
                {i.valor}
              </dd>
              {i.nota && <dd className="basis-full text-right text-charcoal-500 tabular-nums @xl:basis-auto">{i.nota}</dd>}
            </div>
          ))}
        </dl>
        <div className="space-y-3 border-t border-ivory-subtle px-5 py-5 leading-relaxed text-pretty text-charcoal-500 sm:px-7">
          <p>{SEM_IOF}</p>
          <p>{SOBRE_O_CET}</p>
        </div>
      </div>
    </section>
  );
}
