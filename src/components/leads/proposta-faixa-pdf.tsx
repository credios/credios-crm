/* eslint-disable @next/next/no-img-element */
//
// PROPOSTA DO CONSULTOR (CGI) — A4, impressa pelo navegador (window.print()).
//
// Página 1 se sustenta sozinha e segue a ordem das perguntas do cliente:
// quanto recebo, quanto pago por mês, por quanto tempo; depois taxa e CET, a
// comparação dos prazos, o que está na conta e com quem falar. Página 2 traz
// os próximos passos, a conta linha a linha e os termos explicados.
//
// Os números vêm do mesmo motor e da mesma configuração da simulação que a
// Heloísa envia, com o mesmo arredondamento (src/lib/simulador/faixa-texto.ts):
// o cliente não pode ver dois valores para o mesmo caso.
//
// CSS próprio, sem os tokens do CRM: a peça é do cliente, não da tela interna.
//
import React from "react";

import { formatPhoneNacional, whatsappUrl } from "@/lib/formatters/phone";
import type { PropostaFaixaResult, Range } from "@/lib/simulador/faixa";
import { pctTaxa, taxaAPartirDe } from "@/lib/simulador/faixa-config";
import {
  dataBr,
  faixaPct,
  faixaReais,
  faixaTaxa,
  linhaDestaque,
  maisIpca,
  pct,
  prazoEmAnos,
  reais,
  rotuloParcela,
} from "@/lib/simulador/faixa-texto";

/** Quem atende o lead: é com essa pessoa que o cliente fala. */
export type ContatoProposta = { nome: string; whatsapp: string | null; email: string | null };

const reaisCentavos = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

const mascaraCpf = (cpf: string) => {
  const d = (cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.***.***-${d.slice(9, 11)}` : null;
};

const CSS = `
.proposta {
  --azul: #1E4FD6;
  --azul-claro: #EEF3FD;
  --sobre-azul: #E3EBFD;
  --tinta: #111827;
  --apoio: #374151;
  --linha: #E5E7EB;
  --linha-forte: #D1D5DB;
}
.proposta, .proposta * {
  box-sizing: border-box;
  font-family: var(--font-inter), 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}
.proposta .folha {
  display: flex;
  flex-direction: column;
  background: #fff;
  color: var(--tinta);
  font-size: 10.5pt;
  line-height: 1.45;
}
.proposta p, .proposta h1, .proposta h2, .proposta h3, .proposta ol, .proposta ul, .proposta dl, .proposta dd { margin: 0; padding: 0; }
.proposta ol, .proposta ul { list-style: none; }
.proposta a { color: var(--azul); text-decoration: none; font-weight: 600; }
.proposta strong { font-weight: 600; }
.proposta .apoio { color: var(--apoio); }

.proposta .topo { display: flex; align-items: center; justify-content: space-between; gap: 16pt; margin-bottom: 20pt; }
.proposta .topo img { height: 22pt; width: auto; }
.proposta .topo p { text-align: right; color: var(--apoio); line-height: 1.4; }

.proposta h1 { font-size: 19pt; font-weight: 600; letter-spacing: -0.015em; line-height: 1.2; }
.proposta h2 { font-size: 13pt; font-weight: 600; letter-spacing: -0.005em; line-height: 1.3; }
.proposta h3 { font-size: 10.5pt; font-weight: 600; line-height: 1.4; }
.proposta .intro { margin-top: 5pt; color: var(--apoio); overflow-wrap: anywhere; }
.proposta section { break-inside: avoid; margin-top: 20pt; }

.proposta .resposta {
  display: grid;
  grid-template-columns: auto 1fr auto;
  margin-top: 15pt;
  padding: 15pt 0;
  border-radius: 9pt;
  background: var(--azul);
  color: #fff;
  break-inside: avoid;
}
.proposta .resposta > div { padding: 0 17pt; }
.proposta .resposta > div + div { border-left: 0.75pt solid rgba(255, 255, 255, 0.28); }
.proposta .resposta .rotulo, .proposta .resposta .nota { color: var(--sobre-azul); font-size: 10.5pt; white-space: nowrap; }
.proposta .resposta .numero { margin: 3pt 0 2pt; font-size: 19pt; font-weight: 600; letter-spacing: -0.015em; line-height: 1.25; white-space: nowrap; }
.proposta .resposta .numero span { font-size: 13pt; font-weight: 400; color: var(--sobre-azul); }

.proposta .fatos { display: grid; grid-template-columns: repeat(3, auto); justify-content: space-between; gap: 14pt; margin-top: 15pt; break-inside: avoid; }
.proposta .fatos dt { color: var(--apoio); }
.proposta .fatos dd.valor { font-size: 11.5pt; font-weight: 600; white-space: nowrap; }
.proposta .fatos dd.nota { color: var(--apoio); }

.proposta table { width: 100%; border-collapse: collapse; margin-top: 7pt; font-variant-numeric: tabular-nums; }
.proposta th { padding: 0 8pt 6pt; border-bottom: 0.75pt solid var(--linha-forte); font-weight: 600; text-align: right; vertical-align: bottom; line-height: 1.35; }
.proposta th small { display: block; font-size: 10.5pt; font-weight: 400; color: var(--apoio); }
.proposta td { padding: 6.5pt 8pt; border-bottom: 0.5pt solid var(--linha); text-align: right; white-space: nowrap; }
.proposta th:first-child, .proposta td:first-child { text-align: left; }
.proposta td small { margin-left: 5pt; font-size: 10.5pt; font-weight: 400; color: var(--apoio); }
.proposta tr.marcada td { background: var(--azul-claro); font-weight: 600; }
.proposta .legenda { margin-top: 7pt; color: var(--apoio); }

.proposta .colunas { display: grid; grid-template-columns: 1.5fr 1fr; gap: 22pt; }
.proposta .lista { margin-top: 6pt; }
.proposta .lista li { position: relative; padding-left: 15pt; color: var(--apoio); }
.proposta .lista li + li { margin-top: 4pt; }
.proposta .lista li strong { color: var(--tinta); }
.proposta .lista svg { position: absolute; left: 0; top: 3.2pt; width: 9pt; height: 9pt; }

.proposta .passos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14pt; margin-top: 8pt; }
.proposta .passos li { color: var(--apoio); }
.proposta .passos h3 { color: var(--tinta); }
.proposta .passos .n { color: var(--azul); }

.proposta .contato { display: flex; align-items: center; justify-content: space-between; gap: 18pt; margin-top: 22pt; padding: 14pt 17pt; border-radius: 9pt; background: var(--azul-claro); break-inside: avoid; }
.proposta .contato .meios { flex-shrink: 0; text-align: right; }

.proposta .rodape { margin-top: auto; padding-top: 14pt; color: var(--apoio); font-size: 9pt; line-height: 1.45; }

/* Página 2 e página 1 com muitos prazos: linhas mais juntas, para caber. */
.proposta .densa td { padding-top: 3.5pt; padding-bottom: 3.5pt; }
.proposta .densa section, .proposta .densa .contato { margin-top: 14pt; }
.proposta .densa .topo { margin-bottom: 14pt; }
.proposta .densa .resposta { margin-top: 12pt; padding: 11pt 0; }
.proposta .densa .fatos { margin-top: 12pt; }
.proposta .densa .contato { padding-top: 10pt; padding-bottom: 10pt; }
.proposta .conta td:not(:first-child) { width: 27%; }
.proposta .termos { columns: 2; column-gap: 22pt; margin-top: 6pt; }
.proposta .termos > div { break-inside: avoid; padding-bottom: 10pt; }
.proposta .termos dt { font-weight: 600; }
.proposta .termos dd { color: var(--apoio); }

@page { size: A4; margin: 12mm 14mm; }

@media print {
  html, body { background: #fff !important; }
  body * { visibility: hidden; }
  .proposta, .proposta * { visibility: visible; }
  .proposta { position: absolute; left: 0; top: 0; width: 100%; }
  /* Folga em relação aos 273 mm úteis: outro navegador ou papel não gera folha extra. */
  .proposta .folha { min-height: 262mm; break-after: page; }
  .proposta .folha:last-child { break-after: auto; }
}

@media screen {
  .proposta { background: #f3f4f6; padding: 24px 0; overflow-x: auto; }
  .proposta .folha { width: 210mm; min-height: 297mm; padding: 12mm 14mm; margin: 0 auto 24px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
}
`;

function Certo() {
  return (
    <svg
      viewBox="0 0 12 12"
      fill="none"
      stroke="#1E4FD6"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M1.5 6.5 4.5 9.5 10.5 2.5" />
    </svg>
  );
}

function AParte() {
  return (
    <svg viewBox="0 0 12 12" stroke="#6B7280" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M2 6h8" />
    </svg>
  );
}

function Topo({ data }: { data: PropostaFaixaResult }) {
  return (
    <header className="topo">
      <img src="/credios-logo.png" alt="Credios" />
      <p>
        Proposta {data.simulationId}, de {dataBr(data.generatedAt)}
        <br />
        Válida até <strong>{dataBr(data.validUntil)}</strong>
      </p>
    </header>
  );
}

/** "R$ 3.803 a R$ 5.198" com o "a" mais leve, para os valores saltarem. */
function FaixaGrande({ r }: { r: Range }) {
  const [de, ate] = [reais(r.min), reais(r.max)];
  if (de === ate) return <>{de}</>;
  return (
    <>
      {de}
      <span> a </span>
      {ate}
    </>
  );
}

function Prazo({ meses }: { meses: number }) {
  const anos = prazoEmAnos(meses);
  return (
    <>
      {meses} meses{anos && <small>{anos}</small>}
    </>
  );
}

export function PropostaFaixaPDF({
  data,
  contato,
}: {
  data: PropostaFaixaResult;
  contato: ContatoProposta;
}) {
  const idx = maisIpca(data.indexation);
  const pos = data.indexation === "pos";
  const destaque = linhaDestaque(data);
  const cpf = mascaraCpf(data.clientCPF);
  const temSeguros = data.seguros.total > 0;
  // Seguro zerado na configuração (ou imóvel sem valor) não está na conta: avisa.
  const foraDaConta = !temSeguros
    ? "Seguros obrigatórios"
    : data.seguros.dfi === 0
      ? "Seguro do imóvel (DFI)"
      : data.seguros.mip === 0
        ? "Seguro de morte e invalidez (MIP)"
        : null;
  const naConta =
    data.seguros.dfi === 0
      ? "Seguro de morte e invalidez"
      : data.seguros.mip === 0
        ? "Seguro do imóvel"
        : "Seguros obrigatórios";
  const taxaUnica = data.taxaAm.min === data.taxaAm.max;
  const zap = whatsappUrl(contato.whatsapp);

  return (
    <div className="proposta">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />

      {/* ═════════════ PÁGINA 1 ═════════════ */}
      <div className={data.linhas.length > 5 ? "folha densa" : "folha"}>
        <Topo data={data} />

        <h1>Proposta inicial de crédito com garantia de imóvel</h1>
        <p className="intro">
          Preparada para <strong style={{ color: "var(--tinta)" }}>{data.clientName}</strong>. São
          valores estimados: a taxa e a parcela finais saem depois da análise de crédito e da
          avaliação do imóvel.
        </p>

        <div className="resposta">
          <div>
            <p className="rotulo">Você recebe</p>
            <p className="numero">{reais(data.creditAmount)}</p>
            <p className="nota">valor do crédito</p>
          </div>
          <div>
            <p className="rotulo">{rotuloParcela(data)}</p>
            <p className="numero">
              <FaixaGrande r={data.parcelaDestaque} />
            </p>
            <p className="nota">pela tabela Price</p>
          </div>
          <div>
            <p className="rotulo">Prazo</p>
            <p className="numero">{data.prazoDestaque} meses</p>
            <p className="nota">{prazoEmAnos(data.prazoDestaque) ?? "para pagar"}</p>
          </div>
        </div>

        <dl className="fatos">
          <div>
            <dt>Taxa de juros</dt>
            <dd className="valor">{taxaAPartirDe(data.taxaAm.min, data.indexation)}</dd>
            <dd className="nota">
              {taxaUnica ? "" : `até ${pctTaxa(data.taxaAm.max)}, `}conforme a análise
            </dd>
          </div>
          <div>
            <dt>CET estimado em {data.prazoDestaque} meses</dt>
            <dd className="valor">
              {faixaPct(data.cetAm)} a.m.{idx}
            </dd>
            <dd className="nota">
              {faixaPct(data.cetAa)} a.a.{idx}
            </dd>
          </div>
          <div>
            <dt>Renda mínima sugerida</dt>
            <dd className="valor">{reais(data.rendaMinimaSugerida)} por mês</dd>
            <dd className="nota">{data.comprometimentoRendaPct}% da renda, na menor taxa</dd>
          </div>
        </dl>

        <section>
          <h2>Compare os prazos</h2>
          <table>
            <thead>
              <tr>
                <th>Prazo</th>
                <th>
                  Tabela Price
                  <small>1ª parcela</small>
                </th>
                <th>
                  Tabela SAC
                  <small>1ª parcela</small>
                </th>
                <th>
                  CET a.a.{idx}
                  <small>pela Price</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.linhas.map((l) => (
                <tr key={l.prazo} className={l.destaque ? "marcada" : undefined}>
                  <td>
                    <Prazo meses={l.prazo} />
                  </td>
                  <td>{faixaReais(l.price)}</td>
                  <td>{faixaReais(l.sacPrimeira)}</td>
                  <td>{faixaPct(l.cetAa, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="legenda">
            As faixas vão da menor à maior taxa. Na SAC a parcela começa maior e diminui ao longo do
            contrato.{pos ? " Nas duas tabelas, as parcelas são corrigidas pelo IPCA." : ""}
          </p>
        </section>

        <section className="colunas">
          <div>
            <h2>O que já está na conta</h2>
            <ul className="lista">
              <li>
                <Certo />
                <strong>Juros</strong> de {faixaTaxa(data.taxaAm)} ao mês{idx}
              </li>
              <li>
                <Certo />
                <strong>IOF</strong> de {reais(data.iof)}, somado ao financiamento
              </li>
              {temSeguros && (
                <li>
                  <Certo />
                  <strong>{naConta}</strong>, cerca de {reais(data.seguros.total)} por mês
                </li>
              )}
            </ul>
          </div>
          <div>
            <h2>O que fica à parte</h2>
            <ul className="lista">
              <li>
                <AParte />
                Avaliação do imóvel e cartório
              </li>
              <li>
                <AParte />
                Tarifa mensal, quando houver
              </li>
              {foraDaConta && (
                <li>
                  <AParte />
                  {foraDaConta}
                </li>
              )}
            </ul>
          </div>
        </section>

        <div className="contato">
          <div>
            <h2>Próximo passo: uma conversa</h2>
            <p className="apoio">
              Tire suas dúvidas e ajuste valor e prazo com {contato.nome}, da Credios.
            </p>
          </div>
          <div className="meios">
            {zap && (
              <p>
                WhatsApp <a href={zap}>{formatPhoneNacional(contato.whatsapp)}</a>
              </p>
            )}
            {contato.email && (
              <p>
                <a href={`mailto:${contato.email}`}>{contato.email}</a>
              </p>
            )}
          </div>
        </div>

        <footer className="rodape">
          Estimativa sujeita à análise de crédito e à avaliação do imóvel. Não é aprovação de
          crédito nem proposta formal, e as condições podem mudar até a contratação.
        </footer>
      </div>

      {/* ═════════════ PÁGINA 2 ═════════════ */}
      <div className="folha densa">
        <Topo data={data} />

        <h1>Próximos passos</h1>
        <ol className="passos">
          <li>
            <h3>
              <span className="n">1.</span> Conversa
            </h3>
            Ajustamos o valor e o prazo ao que você precisa.
          </li>
          <li>
            <h3>
              <span className="n">2.</span> Documentos
            </h3>
            Matrícula do imóvel, IPTU, documentos pessoais e de renda.
          </li>
          <li>
            <h3>
              <span className="n">3.</span> Análise
            </h3>
            As instituições parceiras definem as condições finais.
          </li>
          <li>
            <h3>
              <span className="n">4.</span> Contrato
            </h3>
            Se aprovado, você assina e o valor sai após o registro.
          </li>
        </ol>

        <section>
          <h2>A conta, linha a linha</h2>
          <p className="apoio">
            Exemplo em {data.prazoDestaque} meses, pela tabela Price. Você recebe{" "}
            {reais(data.creditAmount)}; com o IOF de {reais(data.iof)}, o total financiado é de{" "}
            {reais(data.totalTomado)}
            {data.propertyValue > 0 &&
              `. O crédito equivale a ${pct(data.ltv, 1)} do valor do imóvel (${reais(data.propertyValue)})`}
            .
          </p>

          <table className="conta">
            <thead>
              <tr>
                <th />
                <th>{taxaUnica ? "Taxa estimada" : "Na menor taxa"}</th>
                {!taxaUnica && <th>Na maior taxa</th>}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [`Juros ao mês${idx}`, (k) => pctTaxa(data.taxaAm[k])],
                  [
                    "Parcela com juros e IOF",
                    (k) => reaisCentavos(destaque.price[k] - data.seguros.total),
                  ],
                  ...(data.seguros.mip > 0
                    ? ([
                        [
                          "Seguro de morte e invalidez (MIP)",
                          () => reaisCentavos(data.seguros.mip),
                        ],
                      ] satisfies LinhaConta[])
                    : []),
                  ...(data.seguros.dfi > 0
                    ? ([
                        ["Seguro do imóvel (DFI)", () => reaisCentavos(data.seguros.dfi)],
                      ] satisfies LinhaConta[])
                    : []),
                  ["1ª parcela", (k) => reaisCentavos(destaque.price[k]), "marcada"],
                  [
                    pos ? "Última parcela, sem contar o IPCA" : "Última parcela",
                    (k) => reaisCentavos(destaque.priceUltima[k]),
                  ],
                  [`CET ao mês${idx}`, (k) => pct(data.cetAm[k])],
                  [`CET ao ano${idx}`, (k) => pct(data.cetAa[k])],
                ] satisfies LinhaConta[]
              ).map(([rotulo, valor, classe]) => (
                <tr key={rotulo} className={classe}>
                  <td>{rotulo}</td>
                  <td>{valor("min")}</td>
                  {!taxaUnica && <td>{valor("max")}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2>Para entender os termos</h2>
          <dl className="termos">
            <div>
              <dt>Price ou SAC</dt>
              <dd>
                São duas formas de pagar a mesma dívida. A Price começa com parcela menor. A SAC
                começa com parcela maior, que diminui ao longo do contrato: pede mais renda no
                início, mas o custo total tende a ser menor.
              </dd>
            </div>
            <div>
              <dt>{pos ? "Taxa + IPCA" : "Taxa pré-fixada"}</dt>
              <dd>
                {pos
                  ? "O IPCA é o índice oficial de inflação. O saldo e as parcelas são corrigidos por ele ao longo do contrato. Como ninguém sabe a inflação futura, os valores aqui estão em reais de hoje."
                  : "Os juros são definidos na contratação e valem até o fim do contrato, sem correção pela inflação."}
              </dd>
            </div>
            <div>
              <dt>Por que a taxa aparece em faixa</dt>
              <dd>
                A taxa final depende do seu perfil, da renda comprovada e da avaliação do imóvel. A
                faixa mostra a menor e a maior estimadas hoje.
              </dd>
            </div>
            <div>
              <dt>Seguros MIP e DFI</dt>
              <dd>
                São obrigatórios em crédito com garantia de imóvel. O MIP quita o saldo devedor em
                caso de morte ou invalidez permanente. O DFI cobre danos ao imóvel, como incêndio e
                alagamento. O valor exato depende da idade e da seguradora.
              </dd>
            </div>
            <div>
              <dt>CET, Custo Efetivo Total</dt>
              <dd>
                O CET reúne em uma única taxa todos os custos da operação: juros, IOF, seguros e
                tarifas. É o número correto para comparar propostas de instituições diferentes —
                taxas isoladas podem enganar quando há tarifas ou seguros embutidos.
              </dd>
            </div>
          </dl>
        </section>

        <footer className="rodape">
          {cpf ? `CPF do titular: ${cpf}. ` : ""}
          Estimativa sujeita à análise de crédito e à avaliação do imóvel. Não é aprovação de
          crédito nem proposta formal, e as condições podem mudar até a contratação.
        </footer>
      </div>
    </div>
  );
}

/** Rótulo, valor em cada ponta da faixa e, opcional, a classe da linha. */
type LinhaConta = [string, (ponta: keyof Range) => string, string?];
