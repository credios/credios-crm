import type { Carencia, CondicoesCondominio, LinhaCondominio } from "@/lib/condominio/simulacao";
import { CARENCIAS } from "@/lib/condominio/simulacao";
import { dinheiro, porcento } from "@/lib/condominio/textos";

import { OPCAO, PAINEL, RADIO, semQuebra } from "./estilos";

const PERGUNTA = "text-xl font-bold tracking-tight";
const APOIO = "leading-relaxed text-pretty text-charcoal-500";

export function EscolhaDaCarencia({
  carencia,
  efeito,
  onMudar,
}: {
  carencia: Carencia;
  /** O que a espera muda na parcela e no total; null com o valor fora da faixa. */
  efeito: { de: number; para: number; aumento: number } | null;
  onMudar: (c: Carencia) => void;
}) {
  return (
    <fieldset className="min-w-0" aria-describedby="carencia-ajuda">
      <legend>
        <h2 className={PERGUNTA}>Quando começa a pagar?</h2>
      </legend>
      <p id="carencia-ajuda" className={`mt-1 ${APOIO}`}>
        A carência é o tempo entre receber o dinheiro e pagar a primeira parcela.
      </p>
      {/* O fundo cinza entre as células vira a divisória, lado a lado ou empilhadas. */}
      <div className={`mt-4 flex flex-wrap gap-px bg-ivory-subtle! ${PAINEL}`}>
        {CARENCIAS.map((c) => (
          <label
            key={c}
            className={`flex min-h-16 flex-[1_1_6.25rem] items-center justify-center gap-2.5 bg-white px-2 text-lg font-semibold max-[22rem]:gap-2 max-[22rem]:px-1 max-[22rem]:text-base whitespace-nowrap ${OPCAO}`}
          >
            <input
              type="radio"
              name="carencia"
              value={c}
              checked={c === carencia}
              onChange={() => onMudar(c)}
              className={RADIO}
            />
            {c} dias
          </label>
        ))}
      </div>
      <p className={`mt-3 ${APOIO}`}>
        {carencia === 30 ? (
          "Com 30 dias, o total a pagar é o menor. Com 60 ou 90, o número de parcelas não muda e os juros da espera já entram na parcela."
        ) : (
          <>
            {efeito && (
              <strong className="font-semibold text-blue-950">
                {semQuebra(
                  `Com ${carencia} dias, cada parcela passa de ${dinheiro(efeito.de)} para ${dinheiro(efeito.para)}, e o total aumenta ${dinheiro(efeito.aumento)}. `,
                )}
              </strong>
            )}
            O número de parcelas não muda.
          </>
        )}
      </p>
    </fieldset>
  );
}

/** Na coluna, todo valor leva centavos: sem eles, os algarismos não se alinham. */
const naColuna = (v: number) => (dinheiro(v).includes(",") ? dinheiro(v) : `${dinheiro(v)},00`);

// Letra muito ampliada no celular: tudo numa coluna só, para nenhum valor sair da tela.
const EMPILHA = "@max-[18rem]:col-start-2 @max-[18rem]:text-left";
const COLUNAS =
  "grid grid-cols-[1.375rem_auto_1fr] items-center gap-x-2.5 px-5 @max-[18rem]:grid-cols-[1.375rem_1fr] @[22rem]:gap-x-3.5 sm:px-7 @xl:grid-cols-[1.375rem_5.5rem_6.25rem_1fr_9.5rem]";

/** Todos os prazos, com a parcela de cada um. Valor fora da faixa: as taxas ficam, os valores somem. */
export function EscolhaDoPrazo({
  valor,
  condicoes,
  linhas,
  meses,
  onMudar,
}: {
  valor: number | null;
  condicoes: CondicoesCondominio;
  linhas: LinhaCondominio[] | null;
  meses: number;
  onMudar: (meses: number) => void;
}) {
  return (
    <fieldset className="min-w-0" aria-describedby="prazo-ajuda">
      <legend>
        <h2 className={PERGUNTA}>{valor === null ? "Parcelas" : semQuebra(`Parcelas para ${dinheiro(valor)}`)}</h2>
      </legend>
      <p id="prazo-ajuda" className={`mt-1 ${APOIO}`}>
        {valor === null
          ? "Os valores aparecem quando você corrigir o valor do crédito."
          : "Já são as parcelas finais, com os juros incluídos. Um prazo maior costuma baixar a parcela e aumentar o total."}
      </p>
      <div className={`@container mt-4 ${PAINEL}`}>
        <div aria-hidden className={`hidden border-b border-ivory-subtle py-3 text-charcoal-500 @xl:grid ${COLUNAS}`}>
          <span className="col-start-2">Prazo</span>
          <span className="text-right whitespace-nowrap">Juros ao mês</span>
          <span className="text-right">Total</span>
          <span className="text-right">Parcela</span>
        </div>
        <div className="divide-y divide-ivory-subtle">
          {condicoes.prazos.map((p, i) => {
            const l = linhas?.[i];
            return (
              <label key={p.meses} className={`py-3 @xl:min-h-14 ${COLUNAS} ${OPCAO}`}>
                <input
                  type="radio"
                  name="prazo"
                  value={p.meses}
                  checked={p.meses === meses}
                  onChange={() => onMudar(p.meses)}
                  className={`row-span-2 @max-[18rem]:row-span-1 @xl:row-span-1 ${RADIO}`}
                />
                <span className="text-lg font-semibold whitespace-nowrap">
                  {p.meses} {p.meses === 1 ? "mês" : "meses"}
                </span>
                <span
                  className={`col-start-3 row-start-1 text-right text-xl font-bold tracking-tight whitespace-nowrap tabular-nums @max-[18rem]:row-start-2 @xl:col-start-5 ${EMPILHA}`}
                >
                  <span className="sr-only">, parcela de </span>
                  {l ? (
                    naColuna(l.parcela)
                  ) : (
                    <>
                      <span aria-hidden>—</span>
                      <span className="sr-only">sem valor</span>
                    </>
                  )}
                </span>
                <span className="col-start-2 row-start-2 self-start text-sm whitespace-nowrap text-charcoal-500 tabular-nums @max-[18rem]:row-start-3 @[22rem]:text-base @xl:col-start-3 @xl:row-start-1 @xl:self-auto @xl:text-right">
                  <span className="sr-only">, juros de </span>
                  {porcento(p.taxaAm)}
                  <span className="@xl:sr-only"> ao mês</span>
                </span>
                <span
                  className={`col-start-3 row-start-2 text-right text-sm text-charcoal-500 tabular-nums @max-[18rem]:row-start-4 @[22rem]:text-base @xl:col-start-4 @xl:row-start-1 ${EMPILHA}`}
                >
                  {l && (
                    <>
                      <span className="sr-only">, </span>
                      <span className="@xl:sr-only">total </span>
                      <span className="whitespace-nowrap">{naColuna(l.total)}</span>
                    </>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}
