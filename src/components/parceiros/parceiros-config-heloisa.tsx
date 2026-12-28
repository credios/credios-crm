"use client";

import { Check, Copy, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Section } from "@/components/shared/section";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatPhoneNacional } from "@/lib/formatters/phone";
import { mensagemDeErro } from "@/lib/mensagens-erro";
import { CARGO_MAX, normalizarChaveHeloisa } from "@/lib/validators/parceiros-config";

// "Heloísa e cadastro" em Parceiros → Configurações (só admin). Aqui se liga
// atendimento automático e página pública: nada vale antes de "Salvar".

export type PessoaDoRelacionamento = {
  id: string;
  nome: string;
  email: string;
  /** Número de trabalho (E.164). Null = o parceiro não vê botão de WhatsApp. */
  whatsapp: string | null;
  foto: string | null;
};

type Inicial = {
  relacionamentoUserId: string | null;
  relacionamentoCargo: string | null;
  heloisaParceiros: string;
  cadastroPublico: boolean;
  limiteVolumeCpfCentavos: number | null;
};

type ModoHeloisa = "off" | "lista" | "on";

const NINGUEM = "ninguem";
/** O que o portal mostra quando o cargo fica em branco. */
const CARGO_PADRAO = "Responsável pelo relacionamento com parceiros";

const MODOS: { valor: ModoHeloisa; rotulo: string; detalhe: string }[] = [
  {
    valor: "off",
    rotulo: "Desligada",
    detalhe: "Quem escreve sobre parceria fica na caixa de entrada, para a equipe responder.",
  },
  {
    valor: "lista",
    rotulo: "Só estes telefones",
    detalhe: "Para testar. Ela atende só os números da lista.",
  },
  {
    valor: "on",
    rotulo: "Ligada",
    detalhe: "Ela tira dúvidas, faz o cadastro e envia o contrato a quem escreve sobre parceria.",
  },
];

const CADASTRO: { valor: "nao" | "sim"; rotulo: string; detalhe: string }[] = [
  {
    valor: "nao",
    rotulo: "Desligado",
    detalhe: "Só se cadastra quem recebe um convite ou o link da Heloísa.",
  },
  {
    valor: "sim",
    rotulo: "Ligado",
    detalhe: "Qualquer pessoa com o endereço faz o cadastro e recebe o contrato para assinar.",
  },
];

export function ParceirosConfigHeloisa({
  inicial,
  pessoas,
  enderecoCadastro,
}: {
  inicial: Inicial;
  pessoas: PessoaDoRelacionamento[];
  enderecoCadastro: string;
}) {
  const router = useRouter();
  const [quem, setQuem] = useState(inicial.relacionamentoUserId ?? NINGUEM);
  const [cargo, setCargo] = useState(inicial.relacionamentoCargo ?? "");
  const [modo, setModo] = useState<ModoHeloisa>(
    inicial.heloisaParceiros === "on" || inicial.heloisaParceiros === "off"
      ? inicial.heloisaParceiros
      : "lista",
  );
  const [telefones, setTelefones] = useState(
    ["on", "off"].includes(inicial.heloisaParceiros)
      ? ""
      : inicial.heloisaParceiros.split(",").map(formatPhoneNacional).join("\n"),
  );
  const [aberto, setAberto] = useState<"sim" | "nao">(inicial.cadastroPublico ? "sim" : "nao");
  const [limite, setLimite] = useState(inicial.limiteVolumeCpfCentavos);
  const [erroTelefones, setErroTelefones] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pessoa = pessoas.find((p) => p.id === quem) ?? null;
  const saiu = quem !== NINGUEM && !pessoa;

  async function salvar() {
    const chave = normalizarChaveHeloisa(modo === "lista" ? telefones : modo);
    setErroTelefones(chave.ok ? null : chave.erro);
    if (!chave.ok) return;
    setBusy(true);
    const res = await fetch("/api/parceiros/configuracoes", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        // Quem saiu do CRM não volta a ser gravado: a escolha fica em branco.
        relacionamentoUserId: pessoa?.id ?? null,
        relacionamentoCargo: cargo.trim() || null,
        heloisaParceiros: chave.valor,
        cadastroPublico: aberto === "sim",
        limiteVolumeCpfCentavos: limite || null,
      }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast.error(mensagemDeErro((await res?.json().catch(() => ({}))) ?? {}, "salvar"));
      return;
    }
    toast.success("Configuração salva.");
    router.refresh();
  }

  return (
    <Section title="Heloísa e cadastro">
      <div className="space-y-7">
        <Bloco
          titulo="Quem fala com os parceiros"
          ajuda="Aparece no portal, nos e-mails e nas mensagens da Heloísa. Não muda quem recebe os clientes."
        >
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cfg-quem">Pessoa</Label>
              <Select value={quem} onValueChange={(v) => setQuem(v ?? NINGUEM)} disabled={busy}>
                <SelectTrigger id="cfg-quem" className="w-full">
                  <SelectValue>
                    {(v: unknown) =>
                      v === NINGUEM
                        ? "Contato geral da Credios"
                        : (pessoas.find((p) => p.id === v)?.nome ?? "Escolha uma pessoa")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {pessoas.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome}
                    </SelectItem>
                  ))}
                  <SelectItem value={NINGUEM}>Contato geral da Credios</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfg-cargo">Cargo</Label>
              <Input
                id="cfg-cargo"
                value={cargo}
                maxLength={CARGO_MAX}
                placeholder={CARGO_PADRAO}
                onChange={(e) => setCargo(e.target.value)}
                disabled={busy || quem === NINGUEM}
              />
            </div>
          </div>
          {saiu && (
            <Alert variant="warning">
              <AlertDescription>
                A pessoa escolhida antes não está mais ativa no CRM. Os parceiros veem o contato
                geral. Escolha outra.
              </AlertDescription>
            </Alert>
          )}
          {pessoa && !pessoa.whatsapp && (
            <Alert variant="warning">
              <AlertDescription>
                {pessoa.nome} não tem número de trabalho cadastrado. Os parceiros veem só o e-mail,
                sem botão de WhatsApp.
              </AlertDescription>
            </Alert>
          )}
          {pessoa && <PreviaDoCartao pessoa={pessoa} cargo={cargo.trim() || CARGO_PADRAO} />}
        </Bloco>

        <Bloco titulo="Heloísa para parceiros">
          <Opcoes
            rotulo="Heloísa para parceiros"
            opcoes={MODOS}
            valor={modo}
            onMudar={setModo}
            disabled={busy}
          />
          {modo === "lista" && (
            <div className="space-y-1.5">
              <Label htmlFor="cfg-telefones">Telefones com DDD, um por linha</Label>
              <Textarea
                id="cfg-telefones"
                rows={3}
                value={telefones}
                placeholder="(47) 99999-0000"
                onChange={(e) => {
                  setTelefones(e.target.value);
                  setErroTelefones(null);
                }}
                aria-invalid={erroTelefones != null}
                aria-describedby={erroTelefones ? "cfg-telefones-erro" : undefined}
                disabled={busy}
              />
              {erroTelefones && (
                <p id="cfg-telefones-erro" role="alert" className="text-xs text-danger-fg">
                  {erroTelefones}
                </p>
              )}
            </div>
          )}
        </Bloco>

        <Bloco titulo="Cadastro aberto no portal">
          <Opcoes
            rotulo="Cadastro aberto no portal"
            opcoes={CADASTRO}
            valor={aberto}
            onMudar={setAberto}
            disabled={busy}
          />
          <Endereco url={enderecoCadastro} />
        </Bloco>

        <Bloco
          titulo="Aviso de volume em CPF"
          ajuda="Soma o valor liberado das operações do parceiro nos últimos 12 meses. Passou do valor, ele aparece em “Precisa de você”. Em branco, sem aviso."
        >
          <div className="max-w-52 space-y-1.5">
            <Label htmlFor="cfg-limite">Avisar acima de</Label>
            <MoneyInput
              id="cfg-limite"
              decimals={0}
              value={limite}
              onValueChange={setLimite}
              placeholder="Desligado"
              disabled={busy}
            />
          </div>
        </Bloco>

        <Button onClick={() => void salvar()} disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          Salvar
        </Button>
      </div>
    </Section>
  );
}

function Bloco({ titulo, ajuda, children }: { titulo: string; ajuda?: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="space-y-0.5">
        <h3 className="text-sm font-medium text-fg-primary">{titulo}</h3>
        {ajuda && <p className="text-xs text-fg-secondary">{ajuda}</p>}
      </div>
      {children}
    </div>
  );
}

function Opcoes<T extends string>({
  rotulo,
  opcoes,
  valor,
  onMudar,
  disabled,
}: {
  rotulo: string;
  opcoes: { valor: T; rotulo: string; detalhe: string }[];
  valor: T;
  onMudar: (v: T) => void;
  disabled: boolean;
}) {
  return (
    <RadioGroup
      value={valor}
      onValueChange={(v) => onMudar(v as T)}
      disabled={disabled}
      aria-label={rotulo}
      className="gap-3"
    >
      {opcoes.map((o) => (
        <label key={o.valor} className="flex cursor-pointer items-start gap-2.5">
          <RadioGroupItem value={o.valor} className="mt-0.5" />
          <span className="grid gap-0.5">
            <span className="text-sm text-fg-primary">{o.rotulo}</span>
            <span className="text-xs text-fg-secondary">{o.detalhe}</span>
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}

function PreviaDoCartao({ pessoa, cargo }: { pessoa: PessoaDoRelacionamento; cargo: string }) {
  const iniciais = pessoa.nome
    .trim()
    .split(/\s+/)
    .filter((_, i, partes) => i === 0 || i === partes.length - 1)
    .map((x) => x[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-fg-secondary">Como o parceiro vê</p>
      <div className="flex items-center gap-3 rounded-lg border border-line-subtle bg-sunken p-3">
        <Avatar size="lg">
          {pessoa.foto && <AvatarImage src={pessoa.foto} alt="" />}
          <AvatarFallback>{iniciais}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 text-sm">
          <p className="font-medium text-fg-primary">{pessoa.nome}</p>
          <p className="text-fg-secondary">{cargo}</p>
          <p className="text-xs break-words text-fg-secondary">
            {[pessoa.whatsapp && `WhatsApp ${formatPhoneNacional(pessoa.whatsapp)}`, pessoa.email]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
    </div>
  );
}

function Endereco({ url }: { url: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Input readOnly value={url} aria-label="Endereço do cadastro" onFocus={(e) => e.target.select()} />
      <Button
        variant="outline"
        onClick={() => {
          void navigator.clipboard
            ?.writeText(url)
            .then(() => {
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            })
            .catch(() => toast.error("Não foi possível copiar. Selecione o endereço e copie."));
        }}
      >
        {copiado ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copiado ? "Copiado" : "Copiar"}
      </Button>
    </div>
  );
}
