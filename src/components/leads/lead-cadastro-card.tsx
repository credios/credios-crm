import { AlertTriangle } from "lucide-react";

import { DefinitionList, type CampoDef } from "@/components/shared/definition-list";
import { Section } from "@/components/shared/section";
import { Badge } from "@/components/ui/badge";
import type { CadastroPf } from "@/lib/score/cadastro-pf";
import { cn } from "@/lib/utils";

// Apresentação do Cadastro PF Plus (Direct Data). A resposta traz MUITA
// coisa — a hierarquia aqui é deliberada:
//   1. red flags primeiro (óbito, CPF irregular, nome divergente, renda
//      estimada muito abaixo da declarada);
//   2. fatos de identidade/renda numa lista enxuta;
//   3. listas longas (telefones/e-mails/endereços/domicílio) recolhidas em
//      <details> nativo — sem JS.

type Props = {
  cadastro: CadastroPf;
  /** Rótulo já formatado ("hoje" / "há 3d") — calculado no servidor. */
  consultadoLabel: string;
  /** Dados declarados no form, pra confronto. */
  declarado: { nome: string; rendaMensalCentavos: number | null };
};

const brl = (v: number | null | undefined, frac = 0) =>
  v != null
    ? v.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: frac,
      })
    : "—";

function normalizaNome(n: string | null | undefined): string {
  return (n ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function dataBr(s: string | null | undefined): string | null {
  if (!s) return null;
  return s.split(" ")[0] ?? null;
}

const SUMARIO = "cursor-pointer text-xs font-medium text-fg-secondary hover:text-fg-primary";

export function LeadCadastroCard({ cadastro, consultadoLabel, declarado }: Props) {
  const c = cadastro;

  // ── red flags ──
  const flags: Array<{ texto: string; grave: boolean }> = [];
  if (c.obito) flags.push({ texto: "Óbito registrado para este CPF", grave: true });
  if (c.situacaoCadastral && c.situacaoCadastral.toLowerCase() !== "regular") {
    flags.push({ texto: `CPF ${c.situacaoCadastral} na Receita Federal`, grave: true });
  }
  const nomeOficial = normalizaNome(c.nome);
  const nomeForm = normalizaNome(declarado.nome);
  if (nomeOficial && nomeForm && nomeOficial !== nomeForm && !nomeOficial.startsWith(nomeForm) && !nomeForm.startsWith(nomeOficial)) {
    flags.push({ texto: `Nome oficial difere do informado: "${c.nome}"`, grave: false });
  }
  const rendaDeclarada = declarado.rendaMensalCentavos != null ? declarado.rendaMensalCentavos / 100 : null;
  if (c.rendaEstimada != null && rendaDeclarada != null && rendaDeclarada > 0 && c.rendaEstimada < rendaDeclarada * 0.5) {
    flags.push({
      texto: `Renda estimada (${brl(c.rendaEstimada)}) bem abaixo da declarada (${brl(rendaDeclarada)})`,
      grave: false,
    });
  }

  const campos: CampoDef[] = [
    { label: "Nome oficial", valor: c.nome ?? null },
    {
      label: "Nascimento",
      valor: c.dataNascimento ? `${dataBr(c.dataNascimento)}${c.idade != null ? ` · ${c.idade} anos` : ""}` : null,
    },
    {
      label: "Situação do CPF",
      valor: c.situacaoCadastral
        ? `${c.situacaoCadastral}${dataBr(c.dataSituacaoCadastral) ? ` (desde ${dataBr(c.dataSituacaoCadastral)})` : ""}`
        : null,
    },
    { label: "Nome da mãe", valor: c.nomeMae ?? null },
    { label: "Profissão (CBO)", valor: c.cbo ?? null },
    { label: "Classe social", valor: c.classeSocial ?? null },
    {
      label: "Renda estimada",
      valor:
        c.rendaEstimada != null
          ? `${brl(c.rendaEstimada)}${rendaDeclarada != null ? ` · declarada: ${brl(rendaDeclarada)}` : ""}`
          : null,
      numerico: true,
    },
  ];

  const dom = c.perfilDomiciliar;
  const regular = c.situacaoCadastral?.toLowerCase() === "regular" && !c.obito;

  return (
    <Section
      bare
      title="Cadastro e Receita Federal"
      action={
        <Badge variant={regular ? "success" : "danger"}>
          {c.obito ? "Óbito" : (c.situacaoCadastral ?? "—")}
        </Badge>
      }
    >
      <div className="space-y-3">
        {flags.length > 0 && (
          <ul className="space-y-1">
            {flags.map((f) => (
              <li
                key={f.texto}
                className={cn(
                  "flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium",
                  f.grave ? "bg-danger-bg text-danger-fg" : "bg-warning-bg text-warning-fg",
                )}
              >
                <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
                {f.texto}
              </li>
            ))}
          </ul>
        )}

        <DefinitionList campos={campos} vazioTexto="Sem dados do cadastro." />

        {!!c.telefones?.length && (
          <details>
            <summary className={SUMARIO}>Telefones conhecidos ({c.telefones.length})</summary>
            <ul className="mt-1.5 space-y-1 text-sm">
              {c.telefones.map((t, i) => (
                <li key={i} className="tabular-nums">
                  {t.telefoneComDDD}
                  <span className="ml-2 text-xs text-fg-secondary">
                    {[t.tipoTelefone?.toLowerCase(), t.operadora, t.whatsApp ? "WhatsApp" : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {!!c.emails?.length && (
          <details>
            <summary className={SUMARIO}>E-mails conhecidos ({c.emails.length})</summary>
            <ul className="mt-1.5 space-y-1 text-sm">
              {c.emails.map((e, i) => (
                <li key={i} className="truncate">
                  {e.enderecoEmail}
                </li>
              ))}
            </ul>
          </details>
        )}

        {!!c.enderecos?.length && (
          <details>
            <summary className={SUMARIO}>Endereços conhecidos ({c.enderecos.length})</summary>
            <ul className="mt-1.5 space-y-1.5 text-sm">
              {c.enderecos.map((e, i) => (
                <li key={i}>
                  {[e.logradouro, e.numero, e.complemento].filter(Boolean).join(", ")}
                  <span className="block text-xs text-fg-secondary">
                    {[e.bairro, e.cidade, e.uf, e.cep].filter(Boolean).join(" · ")}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {dom && (
          <details>
            <summary className={SUMARIO}>Perfil domiciliar</summary>
            <dl className="mt-1.5 space-y-1 text-sm">
              {(
                [
                  ["Domicílio", dom.tipoDomicilio],
                  ["Moradores", dom.quantidadeMoradores != null ? String(dom.quantidadeMoradores) : null],
                  ["Renda domiciliar", dom.rendaDomiciliar ? brl(Number(dom.rendaDomiciliar)) : null],
                  [
                    "Renda per capita",
                    dom.rendaPerCapita
                      ? `${brl(Number(dom.rendaPerCapita))}${dom.faixaRendaPerCapita ? ` — ${dom.faixaRendaPerCapita}` : ""}`
                      : null,
                  ],
                  ["Confiabilidade", dom.confiabilidade],
                ] as Array<[string, string | null | undefined]>
              )
                .filter(([, v]) => v)
                .map(([l, v]) => (
                  <div key={l}>
                    <span className="text-xs text-fg-secondary">{l}: </span>
                    <span className="font-medium">{v}</span>
                  </div>
                ))}
            </dl>
          </details>
        )}

        <p className="text-xs text-fg-tertiary">
          Fonte: Direct Data (Cadastro PF Plus) · consultado {consultadoLabel}. Dados de bureaus
          podem estar desatualizados: use como sinal, não como prova.
        </p>
      </div>
    </Section>
  );
}
