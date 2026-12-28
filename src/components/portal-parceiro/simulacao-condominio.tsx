"use client";

import { useRef, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FINALIDADES_CONDOMINIO } from "@/lib/condominio/constants";
import {
  CARENCIAS,
  type Carencia,
  type CondicoesCondominio,
  efeitoDaCarencia,
  type LimitesValor,
  MAX_UNIDADES,
  prazoInicial,
  simularCondominio,
} from "@/lib/condominio/simulacao";
import {
  dinheiro,
  parcelas,
  porcento,
  porUnidade,
  resumo,
  SEM_IOF,
  SOBRE_O_CET,
  SUJEITA,
  total,
  validade,
} from "@/lib/condominio/textos";
import { isValidCnpj, maskCnpj } from "@/lib/formatters/cpf-cnpj";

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
  OPCAO,
  Opcoes,
  Quadro,
  RADIO,
} from "./simulacao-pecas";

const OPCOES_CARENCIA = CARENCIAS.map((c) => ({ valor: c, rotulo: `${c} dias` }));

/** Crédito para condomínio: a mesma conta e as mesmas palavras do link do síndico. */
export function SimulacaoCondominio({
  condicoes,
  limites,
  validadeDias,
  validaAte,
}: {
  condicoes: CondicoesCondominio;
  limites: LimitesValor;
  validadeDias: number;
  validaAte: string;
}) {
  const [valor, setValor] = useState<number | null>(null);
  const [saiuDoValor, setSaiuDoValor] = useState(false);
  const [carencia, setCarencia] = useState<Carencia>(30);
  const [prazo, setPrazo] = useState<number | null>(null);
  const [unidades, setUnidades] = useState("");
  const [nome, setNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [finalidade, setFinalidade] = useState("");
  const raiz = useRef<HTMLDivElement>(null);
  const gerador = useGerarSimulacao(raiz);
  const { campos, mudou } = gerador;

  const meses = prazoInicial(condicoes, prazo);
  const reais = (valor ?? 0) / 100;
  const faixa = `${dinheiro(limites.minimo)} a ${dinheiro(limites.maximo)}`;
  const erroValor =
    reais < limites.minimo || reais > limites.maximo ? `Simule um valor de ${faixa}.` : undefined;
  const erroUnidades =
    unidades && Number(unidades) > MAX_UNIDADES
      ? `Informe até ${MAX_UNIDADES.toLocaleString("pt-BR")} unidades.`
      : undefined;

  const escolha = { valor: reais, carencia, meses, unidades: erroUnidades ? null : Number(unidades) || null };
  const linhas = erroValor ? null : simularCondominio(escolha, condicoes);
  const linha = linhas?.find((l) => l.meses === meses);
  const efeito = linha && carencia !== 30 ? efeitoDaCarencia(escolha, condicoes) : null;
  const cadaUnidade = linha && porUnidade(linha);

  const erros = {
    valor: campos.valorCreditoCentavos ?? (saiuDoValor && valor !== null ? erroValor : undefined),
    unidades: campos.numUnidades ?? erroUnidades,
    nome: campos.condominioNome,
    cnpj: campos.cnpj,
  };

  return (
    <div ref={raiz} className={GRADE}>
      <Anuncio texto={linha ? `${parcelas(linha)}. ${total(linha)}.` : ""} />
      <div className={COLUNA}>
        <Card className="order-1">
          <CardHeader>
            <CardTitle className="text-base">
              <h2>Crédito para o condomínio</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Campo id="sc-valor" label="Valor do crédito" erro={erros.valor} dica={`De ${faixa}.`}>
              <MoneyInput
                id="sc-valor"
                decimals={0}
                placeholder="300.000"
                maxLength={13}
                className={ALTURA}
                value={valor}
                onValueChange={(v) => {
                  setValor(v);
                  mudou("valorCreditoCentavos");
                }}
                onBlur={() => setSaiuDoValor(true)}
                {...ariaDoCampo("sc-valor", erros.valor, true)}
              />
            </Campo>
            <Campo
              id="sc-unidades"
              label="Número de unidades (opcional)"
              erro={erros.unidades}
              dica="Mostra a média por unidade, aqui e no PDF."
            >
              <Input
                id="sc-unidades"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                className={ALTURA}
                value={unidades}
                onChange={(e) => {
                  setUnidades(e.target.value.replace(/\D/g, ""));
                  mudou("numUnidades");
                }}
                {...ariaDoCampo("sc-unidades", erros.unidades, true)}
              />
            </Campo>
            <Opcoes
              nome="sc-carencia"
              legenda="Primeira parcela depois de"
              dica={
                efeito
                  ? `Com ${carencia} dias, cada parcela passa de ${dinheiro(efeito.de)} para ${dinheiro(efeito.para)}, e o total aumenta ${dinheiro(efeito.aumento)}. O número de parcelas não muda.`
                  : "Com 30 dias, o total é o menor. Com 60 ou 90, os juros da espera já entram na parcela."
              }
              opcoes={OPCOES_CARENCIA}
              valor={carencia}
              onMudar={(c) => {
                setCarencia(c);
                mudou("carencia");
              }}
            />
          </CardContent>
        </Card>

        <fieldset
          className="order-2 min-w-0 rounded-xl border bg-card"
          aria-describedby="sc-prazo-dica"
          data-erro={campos.meses ? "true" : undefined}
        >
          {/* Dentro de uma div: a legenda direta do fieldset ficaria em cima da borda. */}
          <legend className="sr-only">Prazo</legend>
          <div className="border-b px-4 py-3">
            <h2 aria-hidden className="text-base font-semibold tracking-tight">
              Escolha o prazo
            </h2>
            <p id="sc-prazo-dica" className={campos.meses ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {campos.meses ?? "Um prazo maior costuma baixar a parcela e aumentar o total."}
            </p>
          </div>
          <div className="divide-y overflow-hidden rounded-b-xl">
            {condicoes.prazos.map((p, i) => {
              const l = linhas?.[i];
              return (
                <label key={p.meses} className={`flex items-center gap-3 px-4 py-2 ${OPCAO}`}>
                  <input
                    type="radio"
                    name="sc-prazo"
                    value={p.meses}
                    checked={p.meses === meses}
                    onChange={() => {
                      setPrazo(p.meses);
                      mudou("meses");
                    }}
                    className={RADIO}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium whitespace-nowrap">{p.meses} meses</span>
                    <span className="block text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {porcento(p.taxaAm)} ao mês
                    </span>
                  </span>
                  {l && (
                    <span className="ml-auto text-right tabular-nums">
                      <span className="sr-only">, parcela de </span>
                      <span className="block font-semibold whitespace-nowrap">{dinheiro(l.parcela)}</span>
                      <span className="block text-xs whitespace-nowrap text-muted-foreground">
                        total de {dinheiro(l.total)}
                      </span>
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>

        {linha && (
          <Card className="order-4">
            <CardHeader>
              <CardTitle className="text-base">
                <h2>A conta completa em {linha.meses} meses</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Extrato itens={resumo(escolha, linha)} />
              <p className="text-xs text-muted-foreground">{SEM_IOF}</p>
              <p className="text-xs text-muted-foreground">{SOBRE_O_CET}</p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className={COLUNA_FIXA}>
        <Quadro className="order-3" rotulo="Parcela" vazio={`Digite um valor de ${faixa}.`}>
          {linha && (
            <>
              <p className="text-base font-semibold">{linha.meses} parcelas de</p>
              <p className="text-3xl font-semibold tracking-tight whitespace-nowrap tabular-nums">
                {dinheiro(linha.parcela)}
              </p>
              <p className="mt-1 text-lg font-semibold tabular-nums">{total(linha)}</p>
              {cadaUnidade && <p className="mt-1 text-sm">{cadaUnidade}.</p>}
              <p className="mt-4 text-xs">
                {validade(validaAte, validadeDias)}. {SUJEITA}
              </p>
            </>
          )}
        </Quadro>
        <CartaoPdf
          gerador={gerador}
          quem="condomínio"
          onGerar={() =>
            void gerador.gerar(
              {
                produto: "CONDOMINIO",
                condominioNome: nome,
                cnpj,
                valorCreditoCentavos: valor ?? 0,
                carencia,
                meses,
                numUnidades: Number(unidades) || null,
                finalidade: finalidade || null,
              },
              {
                valorCreditoCentavos: erroValor,
                numUnidades: erroUnidades,
                condominioNome: nome.trim().length < 3 ? "Informe o nome do condomínio." : undefined,
                cnpj: isValidCnpj(cnpj) ? undefined : cnpj ? "CNPJ inválido." : "Informe o CNPJ do condomínio.",
              },
            )
          }
        >
          <Campo id="sc-nome" label="Nome do condomínio" erro={erros.nome}>
            <Input
              id="sc-nome"
              autoComplete="off"
              maxLength={200}
              className={ALTURA}
              value={nome}
              onChange={(e) => {
                setNome(e.target.value);
                mudou("condominioNome");
              }}
              {...ariaDoCampo("sc-nome", erros.nome)}
            />
          </Campo>
          <Campo id="sc-cnpj" label="CNPJ do condomínio" erro={erros.cnpj}>
            <Input
              id="sc-cnpj"
              autoComplete="off"
              placeholder="00.000.000/0000-00"
              className={ALTURA}
              value={cnpj}
              onChange={(e) => {
                setCnpj(maskCnpj(e.target.value));
                mudou("cnpj");
              }}
              {...ariaDoCampo("sc-cnpj", erros.cnpj)}
            />
          </Campo>
          <Campo
            id="sc-finalidade"
            label="Finalidade (opcional)"
            erro={campos.finalidade}
            dica="Entra na sugestão de texto para a ata."
          >
            <Select
              value={finalidade}
              onValueChange={(v) => {
                setFinalidade(v ?? "");
                mudou("finalidade");
              }}
            >
              <SelectTrigger
                id="sc-finalidade"
                className={ALTURA_SELECT}
                {...ariaDoCampo("sc-finalidade", campos.finalidade, true)}
              >
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {FINALIDADES_CONDOMINIO.map((o) => (
                  <SelectItem key={o} value={o} className={ALTURA_OPCAO}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
        </CartaoPdf>
      </div>
    </div>
  );
}
