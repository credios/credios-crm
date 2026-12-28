import { exemplosDaRegra, type Remuneracao } from "@/app/portal-parceiro/(area)/boas-vindas/conteudo";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import { descreverRegra } from "@/lib/parceiros/comissao-regras";
import { NOTA_FISCAL, QUANDO_RECEBE, VALOR_LIQUIDO } from "@/lib/portal-parceiro/duvidas";
import { produtoNaFrase } from "@/lib/portal-parceiro/produtos-texto";

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Quanto, sobre qual valor e quando o parceiro recebe, só nos produtos dele. */
export function ComoRecebe({ remuneracao, pj }: { remuneracao: Remuneracao[]; pj: boolean }) {
  const futura = remuneracao.filter((r) => !r.contratada);
  return (
    <div className="space-y-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        {remuneracao.map((r) => (
          <div key={r.produto} className="space-y-3 rounded-lg border p-4">
            <div>
              <h3 className="font-medium">{maiuscula(produtoNaFrase(r.produto))}</h3>
              {r.regra ? (
                <p className="mt-1 text-lg font-semibold tabular-nums">{descreverRegra(r.regra)}</p>
              ) : (
                <p className="mt-1 text-muted-foreground">
                  Estamos conferindo o percentual do seu contrato. Fale com a gente para confirmar.
                </p>
              )}
            </div>
            {r.regra && (
              <div>
                <p className="text-xs text-muted-foreground">
                  {r.regra.tipo === "faixas"
                    ? "O percentual da faixa vale para a operação inteira. Exemplos:"
                    : "Exemplo:"}
                </p>
                <ul className="mt-1 space-y-1">
                  {exemplosDaRegra(r.produto, r.regra).map((e) => (
                    <li key={e.baseCentavos} className="tabular-nums">
                      {formatBrlFromCents(e.baseCentavos)} × {e.pct} ={" "}
                      <strong>{formatBrlFromCents(e.valorCentavos)}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground">Quando você recebe</p>
              <p className="mt-0.5">{QUANDO_RECEBE[r.produto]}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="max-w-3xl text-muted-foreground">{VALOR_LIQUIDO}</p>
      {pj && <p className="max-w-3xl text-muted-foreground">{NOTA_FISCAL}</p>}
      <p className="max-w-3xl text-muted-foreground">
        {futura.length === 0
          ? "Vale sempre o que está no contrato que você assinou."
          : futura.length === remuneracao.length
            ? "São as condições do contrato que está esperando a sua assinatura."
            : `Para ${futura.map((r) => produtoNaFrase(r.produto)).join(" e ")}, são as condições do contrato que ainda falta assinar.`}
      </p>
    </div>
  );
}
