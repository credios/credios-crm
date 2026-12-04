"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FINALIDADES_CONDOMINIO } from "@/lib/condominio/constants";
import { UFS } from "@/lib/constants";
import { maskCnpj, maskCpfCnpj } from "@/lib/formatters/cpf-cnpj";
import { formatBrlFromCents } from "@/lib/formatters/currency";
import {
  FUNIL_MIN_CREDITO_CENTAVOS,
  FUNIL_MIN_IMOVEL_CENTAVOS,
  FUNIL_MIN_RENDA_COM_CONJUGE_CENTAVOS,
  FUNIL_MIN_RENDA_TITULAR_CENTAVOS,
} from "@/lib/politica-credito";
import { TIPOS_IMOVEL_PARCEIRO } from "@/lib/portal-parceiro/prequal";

import { InputReais, mascaraTelefone } from "./campos";
import { PRODUTO_LABEL, type Produto } from "@/lib/produtos";

// Indicação de cliente pelo parceiro. O formulário muda conforme o produto;
// a política de crédito (pisos, LTV, renda) é validada no servidor, que
// devolve os erros por campo.

/** Os campos de valor guardam reais inteiros (só dígitos). */
function centavos(digitos: string): number {
  const n = Number(digitos);
  return Number.isFinite(n) && n > 0 ? n * 100 : 0;
}

function Campo({
  id,
  label,
  erro,
  children,
  full,
  dica,
}: {
  id?: string;
  label: string;
  erro?: string;
  children: React.ReactNode;
  full?: boolean;
  dica?: string;
}) {
  return (
    <div
      className={full ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}
      // Marca o campo com erro: depois de um envio recusado, a tela rola até o
      // primeiro (no celular, o alerta do topo ficava duas telas acima).
      data-erro={erro ? "true" : undefined}
    >
      <Label htmlFor={id}>{label}</Label>
      {children}
      {erro ? (
        <p id={id ? `${id}-erro` : undefined} className="text-xs text-destructive">
          {erro}
        </p>
      ) : dica ? (
        <p id={id ? `${id}-dica` : undefined} className="text-xs text-muted-foreground">
          {dica}
        </p>
      ) : null}
    </div>
  );
}

/** Pré-preenchimento (ex.: vindo de uma simulação de condomínio). */
export type IndicacaoInicial = {
  produto?: string;
  nome?: string;
  documento?: string;
  /** Reais inteiros, só dígitos. */
  valorCredito?: string;
  numUnidades?: string;
  finalidade?: string;
};

export function IndicacaoForm({
  produtos,
  inicial,
}: {
  produtos: string[];
  inicial?: IndicacaoInicial;
}) {
  const router = useRouter();
  const [produto, setProduto] = useState(
    inicial?.produto && produtos.includes(inicial.produto) ? inicial.produto : (produtos[0] ?? "CGI"),
  );
  const [f, setF] = useState({
    nome: inicial?.nome ?? "",
    documento: inicial?.documento ?? "",
    whatsapp: "",
    email: "",
    cidade: "",
    estado: "",
    valorCredito: inicial?.valorCredito ?? "",
    observacoes: "",
    // CGI
    tipoImovel: "",
    valorImovel: "",
    rendaTitular: "",
    rendaConjuge: "",
    saldoDevedor: "",
    // Condomínio
    sindicoNome: "",
    finalidade: inicial?.finalidade ?? "",
    numUnidades: inicial?.numUnidades ?? "",
    administradora: "",
  });
  const [consentimento, setConsentimento] = useState(false);
  const [erroConsentimento, setErroConsentimento] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Sobe a cada envio recusado: dispara a rolagem até o primeiro erro.
  const [tentativa, setTentativa] = useState(0);
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [duplicada, setDuplicada] = useState<string | null>(null);

  const cond = produto === "CONDOMINIO";
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((prev) => ({ ...prev, [k]: e.target.value }));
  // O servidor nomeia os campos monetários com sufixo Centavos.
  const err = (k: string) => campos[k] ?? campos[`${k}Centavos`];
  /** aria do input: inválido + descrito pelo texto de erro do campo. */
  const aria = (id: string, k: string) =>
    err(k) ? { "aria-invalid": true as const, "aria-describedby": `${id}-erro` } : {};

  // Política de crédito mostrada ANTES do envio (antes o parceiro descobria os
  // limites por tentativa e erro, às vezes depois de já ter animado o cliente).
  const tipo = TIPOS_IMOVEL_PARCEIRO.find((t) => t.label === f.tipoImovel);
  const imovelCentavos = centavos(f.valorImovel);
  const tetoCentavos =
    tipo && !tipo.foraDaPolitica && imovelCentavos > 0
      ? Math.floor((imovelCentavos * tipo.ltv) / 100) * 100
      : null;

  useEffect(() => {
    if (tentativa === 0) return;
    const alvo = formRef.current?.querySelector<HTMLElement>('[data-erro="true"], [data-erro-geral="true"]');
    if (!alvo) return;
    alvo.scrollIntoView({ behavior: "smooth", block: "center" });
    alvo.querySelector<HTMLElement>("input, textarea, button")?.focus({ preventScroll: true });
  }, [tentativa]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setErroConsentimento(null);
    setCampos({});
    setDuplicada(null);
    if (!consentimento) {
      // Erro ao lado do checkbox, não no topo do formulário longo.
      setErroConsentimento("Marque esta confirmação para enviar a indicação.");
      setTentativa((t) => t + 1);
      return;
    }
    setPending(true);

    const comum = {
      produto,
      nome: f.nome,
      documento: f.documento,
      whatsapp: f.whatsapp,
      email: f.email || null,
      cidade: f.cidade || null,
      estado: f.estado || null,
      valorCreditoCentavos: centavos(f.valorCredito),
      observacoes: f.observacoes || null,
      consentimento: true,
    };
    const corpo = cond
      ? {
          ...comum,
          sindicoNome: f.sindicoNome,
          finalidade: f.finalidade,
          numUnidades: f.numUnidades ? Number(f.numUnidades) : null,
          administradora: f.administradora || null,
        }
      : {
          ...comum,
          tipoImovel: f.tipoImovel,
          valorImovelCentavos: centavos(f.valorImovel),
          rendaTitularCentavos: centavos(f.rendaTitular),
          rendaConjugeCentavos: centavos(f.rendaConjuge),
          saldoDevedorCentavos: centavos(f.saldoDevedor),
        };

    try {
      const res = await fetch("/api/portal-parceiro/clientes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { id: string };
        error?: string;
        campos?: Record<string, string>;
        duplicada?: string;
      };
      if (res.ok && json.data) {
        router.push(`/portal-parceiro/clientes/${json.data.id}?enviada=1`);
        router.refresh();
        return;
      }
      setErro(json.error ?? "Não foi possível enviar a indicação.");
      setCampos(json.campos ?? {});
      setDuplicada(json.duplicada ?? null);
    } catch {
      setErro("Falha de conexão. Confira a internet e tente de novo — o que você digitou continua aqui.");
    }
    setPending(false);
    setTentativa((t) => t + 1);
  }

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-6" noValidate>
      <p className="text-xs text-muted-foreground">Campos com * são obrigatórios.</p>
      {erro && (
        <Alert variant="danger" data-erro-geral={Object.keys(campos).length === 0 ? "true" : undefined}>
          <AlertDescription>
            {erro}{" "}
            {duplicada && (
              <Link href={`/portal-parceiro/clientes/${duplicada}`} className="underline">
                Ver a indicação
              </Link>
            )}
          </AlertDescription>
        </Alert>
      )}

      {produtos.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Produto</CardTitle>
          </CardHeader>
          <CardContent>
            <Select value={produto} onValueChange={(v) => v && setProduto(v)} disabled={pending}>
              <SelectTrigger id="in-produto" aria-label="Produto" className="sm:w-96">
                <SelectValue>
                  {(v: unknown) => PRODUTO_LABEL[v as Produto] ?? String(v ?? "")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {produtos.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PRODUTO_LABEL[p as Produto] ?? p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{cond ? "Condomínio" : "Cliente"}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Campo id="in-nome" label={cond ? "Nome do condomínio *" : "Nome completo *"} erro={err("nome")} full>
            <Input id="in-nome" autoComplete="off" value={f.nome} onChange={set("nome")} disabled={pending} {...aria("in-nome", "nome")} />
          </Campo>
          <Campo id="in-doc" label={cond ? "CNPJ *" : "CPF ou CNPJ *"} erro={err("documento")}>
            <Input
              id="in-doc"
              inputMode="numeric"
              autoComplete="off"
              value={f.documento}
              onChange={(e) =>
                setF((p) => ({
                  ...p,
                  documento: cond ? maskCnpj(e.target.value) : maskCpfCnpj(e.target.value),
                }))
              }
              disabled={pending}
              {...aria("in-doc", "documento")}
            />
          </Campo>
          {cond && (
            <Campo id="in-sind" label="Nome do síndico *" erro={err("sindicoNome")}>
              <Input id="in-sind" autoComplete="off" value={f.sindicoNome} onChange={set("sindicoNome")} disabled={pending} {...aria("in-sind", "sindicoNome")} />
            </Campo>
          )}
          <Campo id="in-wa" label={cond ? "WhatsApp do síndico *" : "WhatsApp *"} erro={err("whatsapp")}>
            <Input id="in-wa" type="tel" inputMode="numeric" autoComplete="off" {...aria("in-wa", "whatsapp")} placeholder="(00) 00000-0000" value={f.whatsapp} onChange={(e) => setF((p) => ({ ...p, whatsapp: mascaraTelefone(e.target.value) }))} disabled={pending} />
          </Campo>
          <Campo id="in-email" label="E-mail" erro={err("email")}>
            <Input id="in-email" type="email" autoComplete="off" value={f.email} onChange={set("email")} disabled={pending} {...aria("in-email", "email")} />
          </Campo>
          <Campo id="in-cidade" label="Cidade" erro={err("cidade")}>
            <Input id="in-cidade" autoComplete="off" value={f.cidade} onChange={set("cidade")} disabled={pending} />
          </Campo>
          <Campo id="in-uf" label="UF" erro={err("estado")}>
            <Select value={f.estado} onValueChange={(v) => setF((p) => ({ ...p, estado: v ?? "" }))} disabled={pending}>
              <SelectTrigger id="in-uf"><SelectValue placeholder="Selecione…" /></SelectTrigger>
              <SelectContent>
                {UFS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
          {cond && (
            <>
              <Campo id="in-unid" label="Número de unidades" erro={err("numUnidades")}>
                <Input id="in-unid" type="number" min="1" step="1" value={f.numUnidades} onChange={set("numUnidades")} disabled={pending} />
              </Campo>
              <Campo id="in-adm" label="Administradora" erro={err("administradora")}>
                <Input id="in-adm" value={f.administradora} onChange={set("administradora")} disabled={pending} />
              </Campo>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Operação</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Campo
            id="in-credito"
            label="Crédito desejado (R$) *"
            erro={err("valorCredito")}
            dica={
              cond
                ? undefined
                : tetoCentavos != null
                  ? `Mínimo de ${formatBrlFromCents(FUNIL_MIN_CREDITO_CENTAVOS)}. Para este imóvel, até ${formatBrlFromCents(tetoCentavos)}.`
                  : `Mínimo de ${formatBrlFromCents(FUNIL_MIN_CREDITO_CENTAVOS)}.`
            }
          >
            <InputReais id="in-credito" value={f.valorCredito} onChange={(v) => setF((p) => ({ ...p, valorCredito: v }))} disabled={pending} placeholder="300.000" />
          </Campo>
          {cond ? (
            <Campo id="in-finalidade" label="Finalidade do crédito *" erro={err("finalidade")}>
              <Select value={f.finalidade} onValueChange={(v) => setF((p) => ({ ...p, finalidade: v ?? "" }))} disabled={pending}>
                <SelectTrigger id="in-finalidade" {...aria("in-finalidade", "finalidade")}><SelectValue placeholder="Selecione…" /></SelectTrigger>
                <SelectContent>
                  {FINALIDADES_CONDOMINIO.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                </SelectContent>
              </Select>
            </Campo>
          ) : (
            <>
              <Campo
                id="in-tipo"
                label="Tipo do imóvel *"
                erro={
                  err("tipoImovel") ??
                  (tipo?.foraDaPolitica
                    ? "Imóvel rural está fora da política de crédito — esta indicação não pode ser enviada."
                    : undefined)
                }
                dica={tipo && !tipo.foraDaPolitica ? `Crédito de até ${Math.round(tipo.ltv * 100)}% do valor do imóvel.` : undefined}
              >
                <Select value={f.tipoImovel} onValueChange={(v) => setF((p) => ({ ...p, tipoImovel: v ?? "" }))} disabled={pending}>
                  <SelectTrigger id="in-tipo" {...aria("in-tipo", "tipoImovel")}><SelectValue placeholder="Selecione…" /></SelectTrigger>
                  <SelectContent>
                    {TIPOS_IMOVEL_PARCEIRO.map((t) => (
                      <SelectItem key={t.label} value={t.label}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Campo>
              <Campo id="in-imovel" label="Valor do imóvel (R$) *" erro={err("valorImovel")} dica={`A partir de ${formatBrlFromCents(FUNIL_MIN_IMOVEL_CENTAVOS)}.`}>
                <InputReais id="in-imovel" value={f.valorImovel} onChange={(v) => setF((p) => ({ ...p, valorImovel: v }))} disabled={pending} placeholder="800.000" />
              </Campo>
              <Campo id="in-saldo" label="Saldo devedor do imóvel (R$)" erro={err("saldoDevedor")} dica="Deixe em branco se o imóvel está quitado.">
                <InputReais id="in-saldo" value={f.saldoDevedor} onChange={(v) => setF((p) => ({ ...p, saldoDevedor: v }))} disabled={pending} />
              </Campo>
              <Campo
                id="in-renda"
                label="Renda mensal do titular (R$) *"
                erro={err("rendaTitular")}
                dica={`A partir de ${formatBrlFromCents(FUNIL_MIN_RENDA_TITULAR_CENTAVOS)}, ou ${formatBrlFromCents(FUNIL_MIN_RENDA_COM_CONJUGE_CENTAVOS)} somando com o cônjuge.`}
              >
                <InputReais id="in-renda" value={f.rendaTitular} onChange={(v) => setF((p) => ({ ...p, rendaTitular: v }))} disabled={pending} />
              </Campo>
              <Campo id="in-renda2" label="Renda do cônjuge (R$)" erro={err("rendaConjuge")} dica="Preencha só se o cônjuge vai somar renda na operação.">
                <InputReais id="in-renda2" value={f.rendaConjuge} onChange={(v) => setF((p) => ({ ...p, rendaConjuge: v }))} disabled={pending} />
              </Campo>
            </>
          )}
          <Campo id="in-obs" label="Observações" erro={err("observacoes")} full>
            <Textarea id="in-obs" rows={3} maxLength={2000} value={f.observacoes} onChange={set("observacoes")} disabled={pending} placeholder="Contexto que ajude a equipe: urgência, melhor horário de contato…" />
          </Campo>
        </CardContent>
      </Card>

      <div className="space-y-1.5" data-erro={erroConsentimento ? "true" : undefined}>
        <label className="flex items-start gap-2 text-sm leading-snug cursor-pointer">
          <Checkbox
            aria-label="Confirmo que tenho autorização do cliente"
            aria-invalid={erroConsentimento ? true : undefined}
            checked={consentimento}
            onCheckedChange={(v) => {
              setConsentimento(v === true);
              if (v === true) setErroConsentimento(null);
            }}
            disabled={pending}
            className="mt-0.5"
          />
          <span>
            Confirmo que tenho autorização do cliente para compartilhar estes dados com a
            Credios para análise de crédito.
          </span>
        </label>
        {erroConsentimento && <p className="text-xs text-destructive">{erroConsentimento}</p>}
      </div>

      <div className="flex items-center justify-end gap-3">
        <Link href="/portal-parceiro/clientes" className="text-sm text-muted-foreground hover:text-foreground">
          Cancelar
        </Link>
        <Button type="submit" className="h-11 sm:h-9" disabled={pending || Boolean(!cond && tipo?.foraDaPolitica)}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          Enviar indicação
        </Button>
      </div>
    </form>
  );
}
