"use client";

import { useMemo, useRef, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FUNIL_MIN_CREDITO_CENTAVOS, FUNIL_MIN_IMOVEL_CENTAVOS } from "@/lib/politica-credito";
import { creditoMaximo, errosDaOperacao, TIPOS_IMOVEL_PARCEIRO } from "@/lib/portal-parceiro/prequal";
import { buildProposta, type PropostaFaixaResult } from "@/lib/simulador/faixa";
import type { Indexacao, SimulacaoFaixaConfig } from "@/lib/simulador/faixa-config";
import {
  dataBr,
  entreReais,
  faixaPct,
  faixaReais,
  faixaTaxa,
  maisIpca,
  oQueAParcelaInclui,
  prazoEmAnos,
  reais,
  rotuloParcela,
  segurosAParte,
} from "@/lib/simulador/faixa-texto";

import { CartaoPdf, useGerarSimulacao } from "./simulacao-gerar";
import {
  ALTURA,
  ALTURA_OPCAO,
  ALTURA_SELECT,
  Anuncio,
  ariaDoCampo,
  Campo,
  COLUNA,
  COLUNA_FIXA,
  Extrato,
  GRADE,
  Opcoes,
  Quadro,
} from "./simulacao-pecas";

// Rural fica fora da política: nem aparece.
const TIPOS = TIPOS_IMOVEL_PARCEIRO.filter((t) => !t.foraDaPolitica);
const CORRECOES = [
  { valor: "pos", rotulo: "Juros + IPCA" },
  { valor: "pre", rotulo: "Juros fixos" },
] as const;

const emReais = (centavos: number) => reais(centavos / 100);
const nomePrazo = (meses: number) => prazoEmAnos(meses) ?? `${meses} meses`;

/** Crédito com garantia de imóvel: a mesma conta e a mesma faixa de taxas da simulação do CRM. */
export function SimulacaoCgi({ config }: { config: SimulacaoFaixaConfig }) {
  const [tipo, setTipo] = useState("");
  const [imovel, setImovel] = useState<number | null>(null);
  const [credito, setCredito] = useState<number | null>(null);
  const [indexacao, setIndexacao] = useState<Indexacao>("pos");
  const [nome, setNome] = useState("");
  const [saiuDe, setSaiuDe] = useState({ imovel: false, credito: false });
  const raiz = useRef<HTMLDivElement>(null);
  const gerador = useGerarSimulacao(raiz);
  const { campos, mudou } = gerador;

  const faltas = errosDaOperacao({
    tipoImovel: tipo,
    valorImovelCentavos: imovel ?? 0,
    valorCreditoCentavos: credito ?? 0,
  });
  const valida = Object.keys(faltas).length === 0;
  const sim = useMemo(
    () =>
      valida
        ? buildProposta(
            {
              clientName: "",
              clientCPF: "",
              creditAmount: (credito ?? 0) / 100,
              propertyValue: (imovel ?? 0) / 100,
              indexation: indexacao,
            },
            config,
            { simulationId: "" },
          )
        : null,
    [valida, credito, imovel, indexacao, config],
  );

  const maximo = faltas.valorImovel ? null : creditoMaximo(tipo, imovel ?? 0);
  const erros = {
    imovel: campos.valorImovelCentavos ?? (saiuDe.imovel && imovel !== null ? faltas.valorImovel : undefined),
    credito: campos.valorCreditoCentavos ?? (saiuDe.credito && credito !== null ? faltas.valorCredito : undefined),
  };

  return (
    <div ref={raiz} className={GRADE}>
      <Anuncio
        texto={
          sim ? `Em ${nomePrazo(sim.prazoDestaque)}, a primeira parcela fica ${entreReais(sim.parcelaDestaque)}.` : ""
        }
      />
      <div className={COLUNA}>
        <Card className="order-1">
          <CardHeader>
            <CardTitle className="text-base">
              <h2>Imóvel e crédito</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Campo
              id="sg-tipo"
              label="Tipo do imóvel"
              erro={campos.tipoImovel}
              dica={
                tipo === "Terreno"
                  ? "O terreno precisa ficar dentro de um condomínio."
                  : "Ainda não trabalhamos com imóvel rural."
              }
              full
            >
              <Select
                value={tipo}
                onValueChange={(v) => {
                  setTipo(v ?? "");
                  mudou("tipoImovel");
                }}
              >
                <SelectTrigger
                  id="sg-tipo"
                  className={ALTURA_SELECT}
                  {...ariaDoCampo("sg-tipo", campos.tipoImovel, true)}
                >
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS.map((t) => (
                    <SelectItem key={t.label} value={t.label} className={ALTURA_OPCAO}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
            <Campo
              id="sg-imovel"
              label="Valor do imóvel"
              erro={erros.imovel}
              dica={`A partir de ${emReais(FUNIL_MIN_IMOVEL_CENTAVOS)}.`}
            >
              <MoneyInput
                id="sg-imovel"
                decimals={0}
                placeholder="800.000"
                maxLength={13}
                className={ALTURA}
                value={imovel}
                onValueChange={(v) => {
                  setImovel(v);
                  mudou("valorImovelCentavos");
                }}
                onBlur={() => setSaiuDe((s) => ({ ...s, imovel: true }))}
                {...ariaDoCampo("sg-imovel", erros.imovel, true)}
              />
            </Campo>
            <Campo
              id="sg-credito"
              label="Valor do crédito"
              erro={erros.credito}
              dica={
                maximo
                  ? `De ${emReais(FUNIL_MIN_CREDITO_CENTAVOS)} a ${emReais(maximo.centavos)} (${maximo.percentual}% do valor do imóvel).`
                  : `A partir de ${emReais(FUNIL_MIN_CREDITO_CENTAVOS)}.`
              }
            >
              <MoneyInput
                id="sg-credito"
                decimals={0}
                placeholder="300.000"
                maxLength={13}
                className={ALTURA}
                value={credito}
                onValueChange={(v) => {
                  setCredito(v);
                  mudou("valorCreditoCentavos");
                }}
                onBlur={() => setSaiuDe((s) => ({ ...s, credito: true }))}
                {...ariaDoCampo("sg-credito", erros.credito, true)}
              />
            </Campo>
            <Opcoes
              nome="sg-correcao"
              legenda="Correção"
              dica={
                indexacao === "pos"
                  ? "As parcelas são corrigidas pelo IPCA, a inflação oficial."
                  : "Sem correção pela inflação. A taxa de juros é maior."
              }
              opcoes={CORRECOES}
              valor={indexacao}
              onMudar={(v) => {
                setIndexacao(v);
                mudou("indexacao");
              }}
            />
          </CardContent>
        </Card>

        {sim && <Parcelas sim={sim} />}
      </div>

      <div className={COLUNA_FIXA}>
        <Quadro className="order-2" rotulo="Parcela" vazio="Informe o tipo e o valor do imóvel e o valor do crédito.">
          {sim && (
            <>
              <p className="text-base font-semibold">Em {nomePrazo(sim.prazoDestaque)}</p>
              <p className="text-2xl font-semibold tracking-tight tabular-nums">{faixaReais(sim.parcelaDestaque)}</p>
              <p className="mt-1 text-sm">{rotuloParcela(sim)}</p>
              <p className="mt-4 text-xs">
                Simulação indicativa, válida até {dataBr(sim.validUntil)}. A aprovação e a taxa final dependem da
                análise de crédito e da avaliação do imóvel.
              </p>
            </>
          )}
        </Quadro>
        <CartaoPdf
          gerador={gerador}
          quem="cliente"
          onGerar={() =>
            void gerador.gerar(
              {
                produto: "CGI",
                clienteNome: nome,
                tipoImovel: tipo,
                valorImovelCentavos: imovel ?? 0,
                valorCreditoCentavos: credito ?? 0,
                indexacao,
              },
              {
                tipoImovel: faltas.tipoImovel,
                valorImovelCentavos: faltas.valorImovel,
                valorCreditoCentavos: faltas.valorCredito,
                clienteNome: nome.trim().length < 3 ? "Informe o nome do cliente." : undefined,
              },
            )
          }
        >
          <Campo id="sg-nome" label="Nome do cliente" erro={campos.clienteNome}>
            <Input
              id="sg-nome"
              autoComplete="off"
              maxLength={200}
              className={ALTURA}
              value={nome}
              onChange={(e) => {
                setNome(e.target.value);
                mudou("clienteNome");
              }}
              {...ariaDoCampo("sg-nome", campos.clienteNome)}
            />
          </Campo>
        </CartaoPdf>
      </div>
    </div>
  );
}

/** Como no PDF: uma coluna na menor taxa, outra na maior; taxa única, uma coluna só. */
function Parcelas({ sim }: { sim: PropostaFaixaResult }) {
  const unica = sim.taxaAm.min === sim.taxaAm.max;
  const ipca = maisIpca(sim.indexation);
  const seguro = segurosAParte(sim)?.replace(/ \(.*\)$/, "").toLowerCase();
  const celula = "py-2.5 pl-3 text-right whitespace-nowrap tabular-nums";
  return (
    <Card className="order-3">
      <CardHeader>
        <CardTitle className="text-base">
          <h2 id="sg-parcelas">Primeira parcela em cada prazo</h2>
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Já com {oQueAParcelaInclui(sim)}. Com menos tempo, a parcela sobe e os juros no total diminuem.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <table aria-labelledby="sg-parcelas" className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th scope="col" className="py-2 text-left font-normal">
                Prazo
              </th>
              {!unica && (
                <th scope="col" className="py-2 pl-3 text-right font-normal">
                  Na menor taxa
                </th>
              )}
              <th scope="col" className="py-2 pl-3 text-right font-normal">
                {unica ? "Parcela" : "Na maior taxa"}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {sim.linhas.map((l) => (
              <tr key={l.prazo} className={l.destaque ? "font-semibold" : undefined}>
                <th scope="row" className={`py-2.5 text-left whitespace-nowrap ${l.destaque ? "font-semibold" : "font-normal"}`}>
                  {nomePrazo(l.prazo)}
                </th>
                {!unica && <td className={celula}>{reais(l.price.min)}</td>}
                <td className={celula}>{reais(l.price.max)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t">
          <Extrato
            itens={[
              { rotulo: "O cliente recebe", valor: reais(sim.creditAmount) },
              { rotulo: "Juros", valor: `${faixaTaxa(sim.taxaAm)} ao mês${ipca}` },
              {
                rotulo: `Custo total (CET) em ${nomePrazo(sim.prazoDestaque)}`,
                valor: `${faixaPct(sim.cetAm)} ao mês${ipca}`,
                nota: `${faixaPct(sim.cetAa)} ao ano${ipca}`,
              },
            ]}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Não estão nesta conta: {seguro ? `${seguro}, ` : ""}avaliação do imóvel e cartório.
        </p>
      </CardContent>
    </Card>
  );
}
