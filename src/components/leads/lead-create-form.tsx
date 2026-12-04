/* eslint-disable react-hooks/incompatible-library */
// `watch()` no JSX dispara re-renders por campo: aceitável neste formulário
// de baixa frequência (1 lead manual em 90 dias). Refatorar para `useWatch`
// se a performance vier a importar.
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronRight, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { FormFooter } from "@/components/shared/form-footer";
import { Section } from "@/components/shared/section";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  ESTADOS_CIVIS,
  OBJETIVOS_CREDITO,
  OCUPACOES,
  SITUACOES_IMOVEL,
  TIPOS_IMOVEL,
  TIPOS_PESSOA,
  UFS,
} from "@/lib/constants";
import {
  detectKind,
  isValidCpfOrCnpj,
  limparDocumento,
  maskCpfCnpj,
} from "@/lib/formatters/cpf-cnpj";
import {
  montarPayloadCgi,
  opcoesQuemAtende,
  QUEM_ATENDE_EU,
  SEM_PARCEIRO,
  type PerfilCriador,
} from "@/lib/leads/novo-lead";
import { mensagemDeErro, naoFoiPossivel } from "@/lib/mensagens-erro";
import { cn } from "@/lib/utils";

// Formulário de lead manual (CGI). Todos os campos são opcionais, menos nome e
// WhatsApp; o resto fica em "Mais dados". Dinheiro em centavos (MoneyInput).
const dinheiro = z.number().int().nonnegative().nullable().optional();

const formSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome (mínimo de 2 letras)."),
  // CPF/CNPJ é opcional. Se preenchido, valida pelo algoritmo da Receita.
  cpf: z
    .string()
    .optional()
    .refine((v) => !v || v.trim() === "" || isValidCpfOrCnpj(v), "CPF ou CNPJ inválido."),
  estadoCivil: z.string().optional(),
  ocupacao: z.string().optional(),
  rendaMensal: dinheiro,
  whatsapp: z.string().trim().min(8, "Informe o WhatsApp com DDD."),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "E-mail inválido.")
    .optional(),
  cidade: z.string().optional(),
  estado: z.string().optional(),
  objetivoCredito: z.string().optional(),
  tipoImovel: z.string().optional(),
  tipoImovelDetalhes: z.string().optional(),
  situacaoImovel: z.string().optional(),
  tipoPessoa: z.string().optional(),
  valorImovel: dinheiro,
  saldoDevedor: dinheiro,
  valorCredito: dinheiro,
  quemAtende: z.string().optional(),
  parceiroId: z.string().optional(),
  origem: z.string().default("Manual"),
});
type FormValues = z.input<typeof formSchema>;

type Props = {
  currentUser: { id: string; nome: string; perfil: PerfilCriador };
  consultores: { id: string; nome: string }[];
  /** Fontes ativas de `tracking_sources` (carregadas pelo servidor). */
  sources: Array<{ source: string; channel: string; displayName: string; ordem: number }>;
  /** Parceiros habilitados em CGI, para marcar quem indicou. */
  parceiros?: { id: string; nome: string }[];
  /** Começa preenchido (ex.: "Criar lead" na caixa de entrada do WhatsApp). */
  inicial?: { nome?: string; whatsapp?: string };
};

export function LeadCreateForm({ currentUser, consultores, sources, parceiros = [], inicial }: Props) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [maisAberto, setMaisAberto] = useState(false);
  const escolheQuemAtende = currentUser.perfil === "admin" || currentUser.perfil === "gerente";
  const opcoesAtende = opcoesQuemAtende(currentUser.id, currentUser.nome, consultores);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      nome: inicial?.nome ?? "",
      whatsapp: inicial?.whatsapp ?? "",
      email: "",
      origem: "Manual",
      quemAtende: QUEM_ATENDE_EU,
      rendaMensal: null,
      valorImovel: null,
      saldoDevedor: null,
      valorCredito: null,
    },
  });
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = form;

  // Erro dentro de "Mais dados": abre a seção para a pessoa ver onde é.
  const maisVisivel = maisAberto || Boolean(errors.cpf || errors.email);

  async function onSubmit(values: FormValues) {
    setServerError(null);
    setPending(true);

    const payload = montarPayloadCgi(values, {
      perfil: currentUser.perfil,
      userId: currentUser.id,
    });

    let res: Response;
    try {
      res = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch {
      setPending(false);
      const msg = naoFoiPossivel("criar o lead", "Verifique a conexão e tente de novo.");
      setServerError(msg);
      toast.error(msg);
      return;
    }
    const json = (await res.json().catch(() => ({}))) as {
      data?: { id?: string };
      error?: string | unknown;
    };
    setPending(false);

    if (!res.ok) {
      const msg = mensagemDeErro(json, "criar o lead");
      setServerError(msg);
      toast.error(msg);
      return;
    }

    toast.success("Lead criado.");
    const newId = json.data?.id;
    router.push(newId ? `/leads/${newId}` : "/leads");
    router.refresh();
  }

  const origemSelecionada = watch("origem") ?? "Manual";

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate>
      {serverError && (
        <Alert variant="danger" className="mb-4">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <Section title="O essencial" bare>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo id="nome" rotulo="Nome" obrigatorio erro={errors.nome?.message}>
            <Input
              id="nome"
              className="h-9"
              autoComplete="name"
              placeholder="Nome completo"
              disabled={pending}
              aria-invalid={Boolean(errors.nome)}
              {...register("nome")}
            />
          </Campo>
          <Campo id="whatsapp" rotulo="WhatsApp" obrigatorio erro={errors.whatsapp?.message}>
            <Input
              id="whatsapp"
              className="h-9"
              type="tel"
              autoComplete="tel"
              placeholder="(47) 99999-9999"
              disabled={pending}
              aria-invalid={Boolean(errors.whatsapp)}
              {...register("whatsapp")}
            />
          </Campo>
          <Campo id="valorCredito" rotulo="Valor buscado">
            <MoneyInput
              id="valorCredito"
              className="h-9"
              decimals={0}
              placeholder="200.000"
              value={watch("valorCredito") ?? null}
              onValueChange={(v) => setValue("valorCredito", v)}
              disabled={pending}
            />
          </Campo>
          <Campo id="valorImovel" rotulo="Valor do imóvel">
            <MoneyInput
              id="valorImovel"
              className="h-9"
              decimals={0}
              placeholder="500.000"
              value={watch("valorImovel") ?? null}
              onValueChange={(v) => setValue("valorImovel", v)}
              disabled={pending}
            />
          </Campo>
          {escolheQuemAtende && (
            <Campo rotulo="Quem atende">
              <Select
                value={watch("quemAtende") ?? QUEM_ATENDE_EU}
                onValueChange={(v) => setValue("quemAtende", v ?? QUEM_ATENDE_EU)}
                disabled={pending}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue>
                    {(v: unknown) =>
                      opcoesAtende.find((o) => o.valor === v)?.rotulo ?? `Eu (${currentUser.nome})`
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {opcoesAtende.map((o) => (
                    <SelectItem key={o.valor} value={o.valor}>
                      {o.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
          )}
          <Campo rotulo="Origem">
            <Select
              value={origemSelecionada}
              onValueChange={(v) => setValue("origem", v ?? "Manual")}
              disabled={pending}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder="Manual">
                  {(v: unknown) =>
                    sources.find((s) => s.source === v)?.displayName ?? String(v ?? "Manual")
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {sources.map((s) => (
                  <SelectItem key={s.source} value={s.source}>
                    {s.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Campo>
          {parceiros.length > 0 && (
            <Campo rotulo="Parceiro que indicou (opcional)">
              <Select
                value={watch("parceiroId") ?? SEM_PARCEIRO}
                onValueChange={(v) => setValue("parceiroId", v ?? SEM_PARCEIRO)}
                disabled={pending}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue>
                    {(v: unknown) =>
                      typeof v === "string" && v && v !== SEM_PARCEIRO
                        ? (parceiros.find((p) => p.id === v)?.nome ?? "Parceiro")
                        : "Nenhum"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEM_PARCEIRO}>Nenhum</SelectItem>
                  {parceiros.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>
          )}
        </div>
      </Section>

      <div className="mt-6 border-t border-line-subtle pt-4">
        <button
          type="button"
          onClick={() => setMaisAberto((a) => !a)}
          aria-expanded={maisVisivel}
          className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap text-fg-primary"
        >
          <ChevronRight
            aria-hidden
            className={cn("size-4 text-fg-tertiary transition-transform", maisVisivel && "rotate-90")}
          />
          Mais dados (opcional)
          {!maisVisivel && (
            <span className="hidden font-normal text-fg-tertiary sm:inline">CPF, renda, e-mail, cidade, imóvel</span>
          )}
        </button>
      </div>

      {/* Fica montado, só escondido, para não perder o que foi digitado. */}
      <div hidden={!maisVisivel}>
        <Section title="Pessoa" bare className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="cpf" rotulo="CPF ou CNPJ" erro={errors.cpf?.message}>
              <Input
                id="cpf"
                className="h-9"
                inputMode="text"
                autoComplete="off"
                placeholder="000.000.000-00"
                disabled={pending}
                aria-invalid={Boolean(errors.cpf)}
                {...register("cpf", {
                  onChange: (e) => {
                    // Máscara dinâmica: até 11 dígitos é CPF; depois, CNPJ.
                    setValue("cpf", maskCpfCnpj(e.currentTarget.value), { shouldValidate: true });
                  },
                })}
              />
              <DicaDocumento value={watch("cpf") ?? ""} />
            </Campo>
            <Campo rotulo="Tipo de pessoa">
              <SelectSimples
                valor={watch("tipoPessoa")}
                opcoes={TIPOS_PESSOA}
                onChange={(v) => setValue("tipoPessoa", v)}
                desabilitado={pending}
              />
            </Campo>
            <Campo rotulo="Estado civil">
              <SelectSimples
                valor={watch("estadoCivil")}
                opcoes={ESTADOS_CIVIS}
                onChange={(v) => setValue("estadoCivil", v)}
                desabilitado={pending}
              />
            </Campo>
            <Campo rotulo="Ocupação">
              <SelectSimples
                valor={watch("ocupacao")}
                opcoes={OCUPACOES}
                onChange={(v) => setValue("ocupacao", v)}
                desabilitado={pending}
              />
            </Campo>
            <Campo id="rendaMensal" rotulo="Renda mensal">
              <MoneyInput
                id="rendaMensal"
                className="h-9"
                decimals={0}
                value={watch("rendaMensal") ?? null}
                onValueChange={(v) => setValue("rendaMensal", v)}
                disabled={pending}
              />
            </Campo>
          </div>
        </Section>

        <Section title="Contato">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="email" rotulo="E-mail" erro={errors.email?.message}>
              <Input
                id="email"
                className="h-9"
                type="email"
                placeholder="cliente@email.com"
                disabled={pending}
                aria-invalid={Boolean(errors.email)}
                {...register("email")}
              />
            </Campo>
            <div className="grid grid-cols-[1fr_5.5rem] gap-3">
              <Campo id="cidade" rotulo="Cidade">
                <Input id="cidade" className="h-9" disabled={pending} {...register("cidade")} />
              </Campo>
              <Campo rotulo="UF">
                <SelectSimples
                  valor={watch("estado")}
                  opcoes={UFS}
                  onChange={(v) => setValue("estado", v)}
                  desabilitado={pending}
                  placeholder="UF"
                />
              </Campo>
            </div>
          </div>
        </Section>

        <Section title="Imóvel e crédito">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Objetivo do crédito">
              <SelectSimples
                valor={watch("objetivoCredito")}
                opcoes={OBJETIVOS_CREDITO}
                onChange={(v) => setValue("objetivoCredito", v)}
                desabilitado={pending}
              />
            </Campo>
            <Campo rotulo="Tipo de imóvel">
              <SelectSimples
                valor={watch("tipoImovel")}
                opcoes={TIPOS_IMOVEL}
                onChange={(v) => setValue("tipoImovel", v)}
                desabilitado={pending}
              />
            </Campo>
            {/* Terreno e Outro têm aceitação restrita por banco: pedem contexto. */}
            {(watch("tipoImovel") === "Terreno" || watch("tipoImovel") === "Outro") && (
              <div className="sm:col-span-2">
                <Campo
                  id="tipoImovelDetalhes"
                  rotulo="Esclarecimento sobre o imóvel"
                  dica="Terreno e Outro têm aceitação restrita: a triagem precisa desse detalhe."
                >
                  <Textarea
                    id="tipoImovelDetalhes"
                    disabled={pending}
                    rows={3}
                    maxLength={2000}
                    placeholder={
                      watch("tipoImovel") === "Terreno"
                        ? "Localização, tamanho, se é em condomínio, benfeitorias"
                        : "Tipo do imóvel (galpão, fazenda etc.), localização e principais características"
                    }
                    {...register("tipoImovelDetalhes")}
                  />
                </Campo>
              </div>
            )}
            <Campo rotulo="Situação do imóvel">
              <SelectSimples
                valor={watch("situacaoImovel")}
                opcoes={SITUACOES_IMOVEL}
                onChange={(v) => setValue("situacaoImovel", v)}
                desabilitado={pending}
              />
            </Campo>
            {/* Saldo devedor só faz sentido com o imóvel financiado. */}
            {watch("situacaoImovel") === "Financiado" && (
              <Campo
                id="saldoDevedor"
                rotulo="Saldo devedor"
                dica="Quanto ainda falta pagar do financiamento atual."
              >
                <MoneyInput
                  id="saldoDevedor"
                  className="h-9"
                  decimals={0}
                  value={watch("saldoDevedor") ?? null}
                  onValueChange={(v) => setValue("saldoDevedor", v)}
                  disabled={pending}
                />
              </Campo>
            )}
          </div>
        </Section>
      </div>

      <FormFooter>
        <Button
          type="button"
          variant="outline"
          className="h-9"
          onClick={() => router.back()}
          disabled={pending}
        >
          Cancelar
        </Button>
        <Button type="submit" className="h-9" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}
          Criar lead
        </Button>
      </FormFooter>
    </form>
  );
}

/** Campo de formulário: rótulo em cima, controle, dica ou erro embaixo. */
function Campo({
  id,
  rotulo,
  obrigatorio,
  erro,
  dica,
  children,
}: {
  id?: string;
  rotulo: string;
  obrigatorio?: boolean;
  erro?: string;
  dica?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        <span>
          {rotulo}
          {obrigatorio && <span className="ml-0.5 text-danger-fg">*</span>}
        </span>
      </Label>
      {children}
      {erro ? (
        <p className="text-xs text-danger-fg">{erro}</p>
      ) : dica ? (
        <p className="text-xs text-fg-tertiary">{dica}</p>
      ) : null}
    </div>
  );
}

/** Select de lista de textos (o valor é o próprio rótulo). */
function SelectSimples({
  valor,
  opcoes,
  onChange,
  desabilitado,
  placeholder = "Escolha",
}: {
  valor: string | undefined;
  opcoes: readonly string[];
  onChange: (v: string) => void;
  desabilitado?: boolean;
  placeholder?: string;
}) {
  return (
    <Select value={valor ?? ""} onValueChange={(v) => onChange(v ?? "")} disabled={desabilitado}>
      <SelectTrigger className="h-9 w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {opcoes.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Dica embaixo do campo de CPF ou CNPJ: o que falta digitar, ou que está certo. */
function DicaDocumento({ value }: { value: string }) {
  const d = limparDocumento(value);
  const kind = detectKind(value);
  if (!d) return <p className="text-xs text-fg-tertiary">CPF (11 dígitos) ou CNPJ (14).</p>;
  if (kind === "unknown") {
    return (
      <p className="text-xs text-fg-tertiary">
        {d.length} de {d.length < 11 ? "11 (CPF)" : "14 (CNPJ)"} caracteres
      </p>
    );
  }
  if (!isValidCpfOrCnpj(value)) return null; // o erro do campo já aparece
  return <p className="text-xs text-success-fg">{kind === "cpf" ? "CPF válido" : "CNPJ válido"}</p>;
}
