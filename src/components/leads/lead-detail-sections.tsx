"use client";

import Link from "next/link";
import { useState } from "react";

import { LeadEditableCard } from "./lead-editable-card";
import { DefinitionList, type CampoDef } from "@/components/shared/definition-list";
import { Money } from "@/components/shared/money";
import { Section } from "@/components/shared/section";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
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
import {
  ESTADOS_CIVIS,
  OBJETIVOS_CREDITO,
  OCUPACOES,
  SITUACOES_IMOVEL,
  TIPOS_IMOVEL,
  TIPOS_PESSOA,
  UFS,
} from "@/lib/constants";
import { digitsOnly, formatCpf, formatPhoneNacional, whatsappUrl } from "@/lib/formatters/phone";
import {
  creditoTotalBuscadoCentavos,
  temSaldoDevedor,
} from "@/lib/leads/credito-total";
import { PRODUTO_LABEL, type Produto } from "@/lib/produtos";
import { UTM_SOURCE_ALIASES } from "@/lib/tracking/taxonomy";

/** Toque do histórico multi-touch capturado pelo site (coluna leads.touches). */
export type LeadTouch = {
  timestamp?: string;
  referrer?: string;
  referrer_parsed?: string;
  landing_page?: string;
  /** Cookie de utm_source NO MOMENTO do toque — pode ser herdado de visita
   *  anterior (janela de 30 dias), então NÃO prova a origem desta sessão. */
  utm_source?: string;
  utm_campaign?: string;
  is_ai_assistant?: boolean;
};

export type LeadDetailData = {
  id: string;
  nome: string;
  cpf: string | null;
  estadoCivil: string | null;
  ocupacao: string | null;
  rendaMensalCentavos: number | null;
  whatsapp: string | null;
  email: string | null;
  cidade: string | null;
  estado: string | null;
  produto: string;
  objetivoCredito: string | null;
  tipoImovel: string | null;
  tipoImovelDetalhes: string | null;
  situacaoImovel: string | null;
  tipoPessoa: string | null;
  valorImovelCentavos: number | null;
  saldoDevedorCentavos: number | null;
  valorCreditoCentavos: number | null;
  // Endereço do imóvel (garantia)
  imovelCep: string | null;
  imovelLogradouro: string | null;
  imovelNumero: string | null;
  imovelComplemento: string | null;
  imovelBairro: string | null;
  // Cônjuge / coobrigado
  conjugeNome: string | null;
  conjugeCpf: string | null;
  conjugeEmail: string | null;
  conjugeNascimento: string | null;
  conjugeWhatsapp: string | null;
  conjugeCompoeRenda: boolean | null;
  conjugeRendaCentavos: number | null;
  conjugeOcupacao: string | null;
  // Qualificação por WhatsApp (Heloísa / IA)
  qualifObjetivo: string | null;
  qualifTitularidade: string | null;
  qualifImovelRegularizado: string | null;
  qualifPendenciaJuridica: string | null;
  qualifUrgencia: string | null;
  qualifWhatsappStatus: string | null;
  qualifWhatsappEm: string | null;
  bancoAprovador: string | null;
  valorLiberadoCentavos: number | null;
  comissaoCentavos: number | null;
  dataFechamento: string | null;
  // Parceria (Portal de Parceiros)
  parceiroNome: string | null;
  parceiroPortalId: string | null;
  parceiroId: string | null;
  observacoesParceiro: string | null;
  // Taxonomia hierárquica (migration 0017)
  channel: string | null;
  source: string | null;
  paid: boolean | null;
  origem: string | null;        // legado, mirror de source
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  gclid: string | null;
  rede: string | null;
  dispositivo: string | null;
  palavraChave: string | null;
  grupoAnuncios: string | null;
  criativo: string | null;
  tipoCorrespondencia: string | null;
  referrer: string | null;
  paginaEntrada: string | null;
  /** Histórico multi-touch (jsonb) — null em leads antigos ou de webhook externo. */
  touches: LeadTouch[] | null;
};

/** Formulário em coluna única: o painel de dados tem 344 px. */
function FormGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3">{children}</div>;
}

function FormField({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

/** "01310100" / "01310-100" → "01310-100". Mantém original se não tiver 8 dígitos. */
function formatCep(cep: string | null | undefined): string | null {
  if (!cep) return null;
  const d = cep.replace(/\D/g, "");
  if (d.length !== 8) return cep;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

/** "YYYY-MM-DD" → "DD/MM/YYYY". Mantém original se não casar. */
function formatDateBr(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** Número completo com DDI para copiar ("+5547999990000"). */
function telefoneCompleto(phone: string | null | undefined): string | undefined {
  const d = digitsOnly(phone);
  if (!d) return undefined;
  return d.length === 10 || d.length === 11 ? `+55${d}` : `+${d}`;
}

function dinheiro(centavos: number | null | undefined) {
  return centavos != null ? <Money centavos={centavos} variant="inteiro" /> : null;
}

// ============================================================================
// Dados pessoais
// ============================================================================

export function LeadPessoaisCard({ lead, canEdit }: { lead: LeadDetailData; canEdit: boolean }) {
  const [nome, setNome] = useState(lead.nome);
  const [cpf, setCpf] = useState(lead.cpf ?? "");
  const [estadoCivil, setEstadoCivil] = useState(lead.estadoCivil ?? "");
  const [ocupacao, setOcupacao] = useState(lead.ocupacao ?? "");
  const [renda, setRenda] = useState<number | null>(lead.rendaMensalCentavos);

  function reset() {
    setNome(lead.nome);
    setCpf(lead.cpf ?? "");
    setEstadoCivil(lead.estadoCivil ?? "");
    setOcupacao(lead.ocupacao ?? "");
    setRenda(lead.rendaMensalCentavos);
  }

  return (
    <LeadEditableCard
      title="Dados pessoais"
      canEdit={canEdit}
      leadId={lead.id}
      view={[
        { label: "Nome", value: lead.nome },
        {
          label: "CPF",
          value: lead.cpf ? formatCpf(lead.cpf) : null,
          copiar: lead.cpf ? formatCpf(lead.cpf) : undefined,
          numerico: true,
        },
        { label: "Estado civil", value: lead.estadoCivil },
        { label: "Ocupação", value: lead.ocupacao },
        { label: "Renda mensal", value: dinheiro(lead.rendaMensalCentavos), numerico: true },
      ]}
      edit={
        <FormGrid>
          <FormField label="Nome" htmlFor="ed-nome">
            <Input id="ed-nome" value={nome} onChange={(e) => setNome(e.currentTarget.value)} />
          </FormField>
          <FormField label="CPF" htmlFor="ed-cpf">
            <Input id="ed-cpf" value={cpf} onChange={(e) => setCpf(e.currentTarget.value)} placeholder="000.000.000-00" />
          </FormField>
          <FormField label="Estado civil">
            <Select value={estadoCivil} onValueChange={(v) => setEstadoCivil(v ?? "")}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>
                {ESTADOS_CIVIS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Ocupação">
            <Select value={ocupacao} onValueChange={(v) => setOcupacao(v ?? "")}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>
                {OCUPACOES.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Renda mensal" htmlFor="ed-renda">
            <MoneyInput id="ed-renda" value={renda} onValueChange={setRenda} decimals={0} />
          </FormField>
        </FormGrid>
      }
      validate={() => (nome.trim().length < 2 ? "O nome está curto demais." : null)}
      buildPayload={() => ({
        nome: nome.trim(),
        cpf: cpf.trim() || null,
        estadoCivil: estadoCivil || null,
        ocupacao: ocupacao || null,
        rendaMensalCentavos: renda,
      })}
      onSavedReset={reset}
    />
  );
}

// ============================================================================
// Contato
// ============================================================================

export function LeadContatoCard({
  lead,
  canEdit,
  primeira,
}: {
  lead: LeadDetailData;
  canEdit: boolean;
  primeira?: boolean;
}) {
  const [whatsapp, setWhatsapp] = useState(lead.whatsapp ?? "");
  const [email, setEmail] = useState(lead.email ?? "");
  const [cidade, setCidade] = useState(lead.cidade ?? "");
  const [estado, setEstado] = useState(lead.estado ?? "");

  function reset() {
    setWhatsapp(lead.whatsapp ?? "");
    setEmail(lead.email ?? "");
    setCidade(lead.cidade ?? "");
    setEstado(lead.estado ?? "");
  }

  const local = [lead.cidade, lead.estado].filter(Boolean).join(", ");

  return (
    <LeadEditableCard
      title="Contato"
      primeira={primeira}
      canEdit={canEdit}
      leadId={lead.id}
      view={[
        {
          label: "WhatsApp",
          value: lead.whatsapp ? formatPhoneNacional(lead.whatsapp) : null,
          copiar: telefoneCompleto(lead.whatsapp),
          href: whatsappUrl(lead.whatsapp) ?? undefined,
          numerico: true,
        },
        {
          label: "E-mail",
          value: lead.email,
          copiar: lead.email ?? undefined,
          href: lead.email ? `mailto:${lead.email}` : undefined,
        },
        { label: "Cidade", value: local || null },
      ]}
      edit={
        <FormGrid>
          <FormField label="WhatsApp" htmlFor="ed-wa">
            <Input id="ed-wa" type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.currentTarget.value)} placeholder="+5547999999999" />
          </FormField>
          <FormField label="E-mail" htmlFor="ed-email">
            <Input id="ed-email" type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          </FormField>
          <FormField label="Cidade" htmlFor="ed-cidade">
            <Input id="ed-cidade" value={cidade} onChange={(e) => setCidade(e.currentTarget.value)} />
          </FormField>
          <FormField label="UF">
            <Select value={estado} onValueChange={(v) => setEstado(v ?? "")}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>
                {UFS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
        </FormGrid>
      }
      validate={() => (whatsapp.trim().length < 8 ? "Informe o WhatsApp." : null)}
      buildPayload={() => ({
        whatsapp: whatsapp.trim(),
        email: email.trim() || null,
        cidade: cidade.trim() || null,
        estado: estado || null,
      })}
      onSavedReset={reset}
    />
  );
}

// ============================================================================
// Imóvel e crédito (CGI)
// ============================================================================

export function LeadOperacaoCard({ lead, canEdit }: { lead: LeadDetailData; canEdit: boolean }) {
  const [objetivo, setObjetivo] = useState(lead.objetivoCredito ?? "");
  const [tipoImovel, setTipoImovel] = useState(lead.tipoImovel ?? "");
  const [tipoImovelDetalhes, setTipoImovelDetalhes] = useState(lead.tipoImovelDetalhes ?? "");
  const [situacao, setSituacao] = useState(lead.situacaoImovel ?? "");
  const [tipoPessoa, setTipoPessoa] = useState(lead.tipoPessoa ?? "");
  const [valorImovel, setValorImovel] = useState<number | null>(lead.valorImovelCentavos);
  const [saldoDevedor, setSaldoDevedor] = useState<number | null>(lead.saldoDevedorCentavos);
  const [valorCredito, setValorCredito] = useState<number | null>(lead.valorCreditoCentavos);

  function reset() {
    setObjetivo(lead.objetivoCredito ?? "");
    setTipoImovel(lead.tipoImovel ?? "");
    setTipoImovelDetalhes(lead.tipoImovelDetalhes ?? "");
    setSituacao(lead.situacaoImovel ?? "");
    setTipoPessoa(lead.tipoPessoa ?? "");
    setValorImovel(lead.valorImovelCentavos);
    setSaldoDevedor(lead.saldoDevedorCentavos);
    setValorCredito(lead.valorCreditoCentavos);
  }

  // Esclarecimento sobre o tipo de imóvel — só faz sentido pra Terreno/Outro
  // (é onde o consultor precisa de mais contexto pra triagem). Para os demais
  // tipos (Casa, Apartamento, Sala Comercial), o campo é ocultado.
  const showImovelDetalhes = tipoImovel === "Terreno" || tipoImovel === "Outro";

  const view: {
    label: string;
    value: React.ReactNode;
    numerico?: boolean;
  }[] = [];
  // O produto só aparece quando não é o crédito com garantia de imóvel.
  if (lead.produto !== "CGI") {
    view.push({ label: "Produto", value: PRODUTO_LABEL[lead.produto as Produto] ?? lead.produto });
  }
  view.push(
    { label: "Tipo", value: lead.tipoImovel },
    { label: "Situação", value: lead.situacaoImovel },
    { label: "Objetivo", value: lead.objetivoCredito },
    { label: "Tipo de pessoa", value: lead.tipoPessoa },
    { label: "Valor do imóvel", value: dinheiro(lead.valorImovelCentavos), numerico: true },
    { label: "Valor buscado", value: dinheiro(lead.valorCreditoCentavos), numerico: true },
  );
  // Só quando há esclarecimento (não polui o painel dos leads de Casa/Apartamento).
  if (lead.tipoImovelDetalhes) {
    view.push({ label: "Esclarecimento", value: lead.tipoImovelDetalhes });
  }
  // Saldo devedor só aparece quando preenchido (imóvel financiado).
  if (temSaldoDevedor(lead.saldoDevedorCentavos)) {
    view.push({ label: "Saldo devedor", value: dinheiro(lead.saldoDevedorCentavos), numerico: true });
    // Total real da operação quando o imóvel é financiado: o novo crédito
    // precisa cobrir o saldo devedor (quitação) + o valor que o cliente quer
    // receber em mãos. Pra imóvel quitado seria redundante (total == valor buscado).
    if (lead.valorCreditoCentavos != null) {
      view.push({
        label: "Total do crédito",
        numerico: true,
        value: (
          <span title="Valor buscado + saldo devedor">
            <Money
              centavos={creditoTotalBuscadoCentavos(lead.valorCreditoCentavos, lead.saldoDevedorCentavos)}
              variant="inteiro"
            />
          </span>
        ),
      });
    }
  }

  return (
    <LeadEditableCard
      title="Imóvel e crédito"
      canEdit={canEdit}
      leadId={lead.id}
      view={view}
      edit={
        <FormGrid>
          <FormField label="Objetivo do crédito">
            <Select value={objetivo} onValueChange={(v) => setObjetivo(v ?? "")}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>
                {OBJETIVOS_CREDITO.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Tipo de imóvel">
            <Select value={tipoImovel} onValueChange={(v) => setTipoImovel(v ?? "")}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>
                {TIPOS_IMOVEL.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          {showImovelDetalhes && (
            <div className="space-y-1.5">
              <Label htmlFor="ed-imovel-detalhes">Esclarecimento sobre o imóvel</Label>
              <textarea
                id="ed-imovel-detalhes"
                value={tipoImovelDetalhes}
                onChange={(e) => setTipoImovelDetalhes(e.currentTarget.value)}
                rows={3}
                maxLength={2000}
                placeholder={tipoImovel === "Terreno"
                  ? "Localização, tamanho, se é em condomínio, benfeitorias..."
                  : "Tipo do imóvel (galpão, fazenda etc.), localização e principais características..."}
                className="w-full resize-none rounded-lg border border-input bg-card px-2.5 py-2 text-sm text-fg-primary outline-none placeholder:text-fg-faint-2 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
              />
              <p className="text-xs leading-relaxed text-fg-tertiary">
                Preenchido pelo cliente quando escolhe Terreno ou Outro no simulador.
              </p>
            </div>
          )}
          <FormField label="Situação do imóvel">
            <Select value={situacao} onValueChange={(v) => setSituacao(v ?? "")}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>
                {SITUACOES_IMOVEL.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Tipo de pessoa">
            <Select value={tipoPessoa} onValueChange={(v) => setTipoPessoa(v ?? "")}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>
                {TIPOS_PESSOA.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Valor do imóvel" htmlFor="ed-vimovel">
            <MoneyInput id="ed-vimovel" value={valorImovel} onValueChange={setValorImovel} decimals={0} />
          </FormField>
          {/* Saldo devedor: o campo aparece sempre na edição, mas só vale quando a
              situação é "Financiado". Se o imóvel passa de "Financiado" para
              "Quitado", o saldo é zerado ao salvar. */}
          <FormField label="Saldo devedor" htmlFor="ed-saldo">
            <MoneyInput
              id="ed-saldo"
              value={saldoDevedor}
              onValueChange={setSaldoDevedor}
              decimals={0}
              placeholder={situacao === "Financiado" ? "Obrigatório quando financiado" : "Só se financiado"}
            />
          </FormField>
          <FormField label="Valor buscado" htmlFor="ed-vcred">
            <MoneyInput id="ed-vcred" value={valorCredito} onValueChange={setValorCredito} decimals={0} />
          </FormField>
        </FormGrid>
      }
      buildPayload={() => ({
        objetivoCredito: objetivo || null,
        tipoImovel: tipoImovel || null,
        // Esclarecimento só faz sentido pra Terreno/Outro — se admin trocar
        // pra Casa/Apartamento, força null pra evitar dado órfão.
        tipoImovelDetalhes: showImovelDetalhes ? (tipoImovelDetalhes.trim() || null) : null,
        situacaoImovel: situacao || null,
        tipoPessoa: tipoPessoa || null,
        valorImovelCentavos: valorImovel,
        // Quando situação ≠ "Financiado", força null no saldo devedor pra evitar
        // dado órfão (ex: lead muda de Financiado pra Quitado e saldo antigo
        // permaneceria por inércia).
        saldoDevedorCentavos: situacao === "Financiado" ? saldoDevedor : null,
        valorCreditoCentavos: valorCredito,
      })}
      onSavedReset={reset}
    />
  );
}

// ============================================================================
// Endereço do imóvel (garantia)
// ============================================================================

export function LeadEnderecoImovelCard({ lead, canEdit }: { lead: LeadDetailData; canEdit: boolean }) {
  const [cep, setCep] = useState(lead.imovelCep ?? "");
  const [logradouro, setLogradouro] = useState(lead.imovelLogradouro ?? "");
  const [numero, setNumero] = useState(lead.imovelNumero ?? "");
  const [complemento, setComplemento] = useState(lead.imovelComplemento ?? "");
  const [bairro, setBairro] = useState(lead.imovelBairro ?? "");

  function reset() {
    setCep(lead.imovelCep ?? "");
    setLogradouro(lead.imovelLogradouro ?? "");
    setNumero(lead.imovelNumero ?? "");
    setComplemento(lead.imovelComplemento ?? "");
    setBairro(lead.imovelBairro ?? "");
  }

  const hasData = Boolean(
    lead.imovelCep ||
      lead.imovelLogradouro ||
      lead.imovelNumero ||
      lead.imovelComplemento ||
      lead.imovelBairro,
  );
  // Sem endereço e sem permissão de editar → não abre uma seção vazia.
  if (!hasData && !canEdit) return null;

  return (
    <LeadEditableCard
      title="Endereço do imóvel"
      description="Imóvel dado em garantia"
      canEdit={canEdit}
      leadId={lead.id}
      view={[
        { label: "CEP", value: formatCep(lead.imovelCep), numerico: true },
        { label: "Logradouro", value: lead.imovelLogradouro },
        { label: "Número", value: lead.imovelNumero },
        { label: "Complemento", value: lead.imovelComplemento },
        { label: "Bairro", value: lead.imovelBairro },
      ]}
      edit={
        <FormGrid>
          <FormField label="CEP" htmlFor="ed-imovel-cep">
            <Input id="ed-imovel-cep" value={cep} onChange={(e) => setCep(e.currentTarget.value)} placeholder="00000-000" inputMode="numeric" />
          </FormField>
          <FormField label="Logradouro" htmlFor="ed-imovel-logradouro">
            <Input id="ed-imovel-logradouro" value={logradouro} onChange={(e) => setLogradouro(e.currentTarget.value)} placeholder="Rua, avenida..." />
          </FormField>
          <FormField label="Número" htmlFor="ed-imovel-numero">
            <Input id="ed-imovel-numero" value={numero} onChange={(e) => setNumero(e.currentTarget.value)} />
          </FormField>
          <FormField label="Complemento" htmlFor="ed-imovel-complemento">
            <Input id="ed-imovel-complemento" value={complemento} onChange={(e) => setComplemento(e.currentTarget.value)} placeholder="Apto, bloco..." />
          </FormField>
          <FormField label="Bairro" htmlFor="ed-imovel-bairro">
            <Input id="ed-imovel-bairro" value={bairro} onChange={(e) => setBairro(e.currentTarget.value)} />
          </FormField>
        </FormGrid>
      }
      buildPayload={() => ({
        imovelCep: cep.replace(/\D/g, "") || null,
        imovelLogradouro: logradouro.trim() || null,
        imovelNumero: numero.trim() || null,
        imovelComplemento: complemento.trim() || null,
        imovelBairro: bairro.trim() || null,
      })}
      onSavedReset={reset}
    />
  );
}

// ============================================================================
// Cônjuge / coobrigado
// ============================================================================

const ESTADOS_CIVIS_COM_CONJUGE = new Set(["Casado(a)", "União Estável"]);

export function LeadConjugeCard({ lead, canEdit }: { lead: LeadDetailData; canEdit: boolean }) {
  const [nome, setNome] = useState(lead.conjugeNome ?? "");
  const [cpf, setCpf] = useState(lead.conjugeCpf ?? "");
  const [nascimento, setNascimento] = useState(lead.conjugeNascimento ?? "");
  const [email, setEmail] = useState(lead.conjugeEmail ?? "");
  const [whatsapp, setWhatsapp] = useState(lead.conjugeWhatsapp ?? "");

  function reset() {
    setNome(lead.conjugeNome ?? "");
    setCpf(lead.conjugeCpf ?? "");
    setNascimento(lead.conjugeNascimento ?? "");
    setEmail(lead.conjugeEmail ?? "");
    setWhatsapp(lead.conjugeWhatsapp ?? "");
  }

  const hasData = Boolean(
    lead.conjugeNome ||
      lead.conjugeCpf ||
      lead.conjugeEmail ||
      lead.conjugeNascimento ||
      lead.conjugeWhatsapp,
  );
  const relevante =
    lead.estadoCivil != null && ESTADOS_CIVIS_COM_CONJUGE.has(lead.estadoCivil);
  // Faz sentido quando o lead é casado/união estável (meação) ou quando já há
  // dados do cônjuge. Para solteiros sem dados, a seção não aparece.
  if (!relevante && !hasData) return null;

  return (
    <LeadEditableCard
      title="Cônjuge"
      description="Participa da garantia (meação)"
      canEdit={canEdit}
      leadId={lead.id}
      view={[
        { label: "Nome", value: lead.conjugeNome },
        {
          label: "CPF",
          value: lead.conjugeCpf ? formatCpf(lead.conjugeCpf) : null,
          copiar: lead.conjugeCpf ? formatCpf(lead.conjugeCpf) : undefined,
          numerico: true,
        },
        { label: "Nascimento", value: formatDateBr(lead.conjugeNascimento) },
        { label: "E-mail", value: lead.conjugeEmail, copiar: lead.conjugeEmail ?? undefined },
        {
          label: "WhatsApp",
          value: lead.conjugeWhatsapp ? formatPhoneNacional(lead.conjugeWhatsapp) : null,
          copiar: telefoneCompleto(lead.conjugeWhatsapp),
          numerico: true,
        },
        { label: "Compõe renda", value: lead.conjugeCompoeRenda == null ? null : lead.conjugeCompoeRenda ? "Sim" : "Não" },
        { label: "Renda", value: dinheiro(lead.conjugeRendaCentavos), numerico: true },
        { label: "Ocupação", value: lead.conjugeOcupacao },
      ]}
      edit={
        <FormGrid>
          <FormField label="Nome completo" htmlFor="ed-conj-nome">
            <Input id="ed-conj-nome" value={nome} onChange={(e) => setNome(e.currentTarget.value)} />
          </FormField>
          <FormField label="CPF" htmlFor="ed-conj-cpf">
            <Input id="ed-conj-cpf" value={cpf} onChange={(e) => setCpf(e.currentTarget.value)} placeholder="000.000.000-00" />
          </FormField>
          <FormField label="Data de nascimento" htmlFor="ed-conj-nasc">
            <Input id="ed-conj-nasc" type="date" value={nascimento} onChange={(e) => setNascimento(e.currentTarget.value)} />
          </FormField>
          <FormField label="E-mail" htmlFor="ed-conj-email">
            <Input id="ed-conj-email" type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          </FormField>
          <FormField label="WhatsApp" htmlFor="ed-conj-wa">
            <Input id="ed-conj-wa" type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.currentTarget.value)} placeholder="+5547999999999" />
          </FormField>
        </FormGrid>
      }
      buildPayload={() => ({
        conjugeNome: nome.trim() || null,
        conjugeCpf: cpf.trim() || null,
        conjugeNascimento: nascimento.trim() || null,
        conjugeEmail: email.trim() || null,
        conjugeWhatsapp: whatsapp.trim() || null,
      })}
      onSavedReset={reset}
    />
  );
}

// ============================================================================
// Parceiro que indicou (leitura; "Definir parceiro" fica no menu Mais)
// ============================================================================

/**
 * Seção "Parceiro que indicou" — só aparece quando o lead veio por parceiro
 * (portal ou cadastro manual). Leitura; a gestão fica em /parceiros e a troca
 * do parceiro, no menu "Mais" do cabeçalho.
 */
export function LeadParceriaCard({ lead }: { lead: LeadDetailData }) {
  if (!lead.parceiroNome && !lead.parceiroPortalId && !lead.observacoesParceiro) {
    return null;
  }
  return (
    <Section title="Parceiro que indicou" className="mt-4 pt-4">
      <dl className="grid grid-cols-[132px_1fr] gap-x-3">
        <dt className="min-h-7 py-1 text-xs text-fg-secondary">Indicado por</dt>
        <dd className="min-h-7 min-w-0 py-1 text-sm">
          {lead.parceiroId ? (
            <Link href={`/parceiros/${lead.parceiroId}`} className="text-text-link hover:underline">
              {lead.parceiroNome ?? "Ver parceiro"}
            </Link>
          ) : (
            (lead.parceiroNome ?? "—")
          )}
        </dd>
        {lead.parceiroPortalId && (
          <>
            <dt className="min-h-7 py-1 text-xs text-fg-secondary">No portal</dt>
            <dd className="min-h-7 min-w-0 py-1 text-sm">
              <a
                href={`https://parceiros.credios.com.br/admin/parceiros/${lead.parceiroPortalId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-text-link hover:underline"
              >
                Abrir cadastro do parceiro
              </a>
            </dd>
          </>
        )}
        {lead.observacoesParceiro && (
          <>
            <dt className="min-h-7 py-1 text-xs text-fg-secondary">Observações</dt>
            <dd className="min-h-7 min-w-0 whitespace-pre-wrap py-1 text-sm">{lead.observacoesParceiro}</dd>
          </>
        )}
      </dl>
    </Section>
  );
}

// ============================================================================
// Qualificação da Heloísa (aba Conversa)
// ============================================================================

const QUALIF_REGULARIZADO: Record<string, string> = {
  sim: "Sim",
  nao: "Não",
  nao_sei: "Não sei",
};
const QUALIF_URGENCIA: Record<string, string> = {
  ate_30_dias: "Até 30 dias",
  "1_3_meses": "1 a 3 meses",
  sem_pressa: "Sem pressa",
};

/** Resumo da qualificação levantada pela Heloísa (IA) no WhatsApp — leitura. */
export function LeadQualificacaoCard({ lead }: { lead: LeadDetailData }) {
  const temAlgo =
    lead.qualifWhatsappStatus ||
    lead.qualifObjetivo ||
    lead.qualifTitularidade ||
    lead.qualifImovelRegularizado ||
    lead.qualifPendenciaJuridica ||
    lead.qualifUrgencia;
  if (!temAlgo) return null;

  const concluida = lead.qualifWhatsappStatus === "concluida";
  const antesDaReuniao = lead.qualifWhatsappStatus === "agenda";
  const campos: CampoDef[] = [
    { label: "Objetivo do crédito", valor: lead.qualifObjetivo },
    { label: "Titularidade do imóvel", valor: lead.qualifTitularidade },
    {
      label: "Documentação regular",
      valor: lead.qualifImovelRegularizado
        ? (QUALIF_REGULARIZADO[lead.qualifImovelRegularizado] ?? lead.qualifImovelRegularizado)
        : null,
    },
    { label: "Pendência jurídica", valor: lead.qualifPendenciaJuridica },
    {
      label: "Urgência",
      valor: lead.qualifUrgencia
        ? (QUALIF_URGENCIA[lead.qualifUrgencia] ?? lead.qualifUrgencia)
        : null,
    },
  ];
  const temLinhas = campos.some((c) => c.valor);

  return (
    <Section
      bare
      title="Qualificação por WhatsApp"
      action={
        <Badge variant={concluida ? "info" : "neutral"}>
          {concluida ? "Concluída" : antesDaReuniao ? "Antes da reunião" : "Em andamento"}
        </Badge>
      }
    >
      {temLinhas ? (
        <DefinitionList campos={campos} />
      ) : (
        <p className="text-sm text-fg-secondary">
          {antesDaReuniao
            ? "Marcou reunião pelo site. Se o cliente escrever antes dela, a Heloísa faz a qualificação."
            : "A Heloísa iniciou a conversa, mas ainda não levantou os dados."}
        </p>
      )}
    </Section>
  );
}

// ── Sessão da conversão × fonte atribuída ────────────────────────────────────
// A fonte atribuída do lead segue o modelo "last non-direct" (cookie de 30
// dias): quem clicou num link do ChatGPT semana passada e voltou digitando a
// URL ainda conta como ChatGPT. Correto pra atribuição, mas a ficha precisa
// mostrar TAMBÉM o que a sessão do cadastro realmente foi — senão a equipe lê
// "ChatGPT" e assume que o clique aconteceu naquela hora.

/**
 * Origem REAL de uma visita, derivada só de evidências da própria sessão:
 * tag na URL de entrada (utm/click ID) ou referrer. Ignora `t.utm_source`
 * de propósito — aquele campo é o cookie no momento do toque, que pode ter
 * sido herdado de visita anterior.
 */
function origemDaSessao(t: LeadTouch): { label: string; tagged: boolean } {
  const lp = t.landing_page ?? "";
  const q = lp.indexOf("?");
  if (q >= 0) {
    const params = new URLSearchParams(lp.slice(q + 1));
    const utm = params.get("utm_source")?.trim().toLowerCase();
    if (utm) return { label: UTM_SOURCE_ALIASES[utm] ?? utm, tagged: true };
    if (params.get("gclid") || params.get("wbraid") || params.get("gbraid"))
      return { label: "Google Ads", tagged: true };
    if (params.get("fbclid")) return { label: "Meta", tagged: true };
    if (params.get("msclkid")) return { label: "Microsoft Ads", tagged: true };
  }
  const rp = (t.referrer_parsed ?? "").trim();
  if (rp && !["direto", "direct", "interno"].includes(rp.toLowerCase())) {
    return { label: rp, tagged: false };
  }
  return { label: "Direta", tagged: false };
}

const fmtTouchData = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function touchDataLabel(iso: string | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : fmtTouchData.format(d);
}

export function LeadOrigemCard({
  lead,
  detalhado = true,
  primeira,
}: {
  lead: LeadDetailData;
  /** false = versão ENXUTA pro consultor (só canal/fonte/tipo). O tracking
   *  completo (UTMs, GCLID, referrer, página) é ferramenta de admin/marketing
   *  — pro consultor é só ruído na ficha. */
  detalhado?: boolean;
  /** Marketing: a origem sobe para o topo do painel. */
  primeira?: boolean;
}) {
  const [jornada, setJornada] = useState(false);

  // Source canônico (migration 0017) + fallback pro legado `origem`.
  const sourceLabel = lead.source ?? lead.origem;
  const channelLabel = lead.channel;

  const touches = lead.touches ?? [];
  const ultimoTouch = touches.length > 0 ? touches[touches.length - 1]! : null;
  const sessaoConversao = ultimoTouch ? origemDaSessao(ultimoTouch) : null;
  // Alerta só no caso inequívoco: cadastro veio de sessão DIRETA mas a fonte
  // atribuída é outra — i.e., a atribuição veio de visita anterior (cookie).
  const atribuicaoPorVisitaAnterior =
    sessaoConversao !== null &&
    sessaoConversao.label === "Direta" &&
    sourceLabel != null &&
    sourceLabel !== "Direct";

  const basicos: CampoDef[] = [
    { label: "Canal", valor: channelLabel },
    { label: "Fonte", valor: sourceLabel },
    {
      label: "Tipo",
      valor:
        lead.paid === null || lead.paid === undefined
          ? null
          : lead.paid
            ? "Pago"
            : "Orgânico",
    },
  ];

  const cabecalho = { bare: primeira, className: primeira ? undefined : "mt-4 pt-4" };

  if (!detalhado) {
    if (basicos.every((c) => !c.valor)) return null;
    return (
      <Section title="Origem" {...cabecalho}>
        <DefinitionList campos={basicos} />
      </Section>
    );
  }

  const detalhes: CampoDef[] = [
    {
      label: "Sessão da conversão",
      valor: sessaoConversao
        ? sessaoConversao.tagged
          ? `${sessaoConversao.label} · link marcado`
          : sessaoConversao.label
        : null,
    },
    { label: "Dispositivo", valor: lead.dispositivo },
    { label: "Rede", valor: lead.rede },
    { label: "Campanha", valor: lead.utmCampaign },
    { label: "Grupo de anúncios", valor: lead.grupoAnuncios },
    { label: "Criativo", valor: lead.criativo },
    { label: "Palavra-chave", valor: lead.palavraChave },
    { label: "Correspondência", valor: lead.tipoCorrespondencia },
    {
      label: "GCLID",
      valor: lead.gclid ? <code className="block break-all text-xs">{lead.gclid}</code> : null,
      copiar: lead.gclid ?? undefined,
    },
    { label: "UTM source", valor: lead.utmSource },
    { label: "UTM medium", valor: lead.utmMedium },
    { label: "UTM term", valor: lead.utmTerm },
    { label: "UTM content", valor: lead.utmContent },
    { label: "Referrer", valor: lead.referrer },
    { label: "Página de entrada", valor: lead.paginaEntrada },
  ];
  const temDetalhes = detalhes.some((c) => c.valor) || touches.length > 0;

  return (
    <Section title="Origem" {...cabecalho}>
      <DefinitionList campos={basicos} vazioTexto="Sem dados de origem." />
      {temDetalhes && (
        <button
          type="button"
          onClick={() => setJornada((v) => !v)}
          aria-expanded={jornada}
          className="mt-1 text-xs text-text-link hover:underline"
        >
          {jornada ? "Esconder a jornada" : "Ver jornada"}
        </button>
      )}
      {jornada && (
        <div className="mt-3 space-y-3">
          {atribuicaoPorVisitaAnterior && (
            <Alert variant="neutral">
              <AlertTitle>Fonte atribuída por visita anterior</AlertTitle>
              <AlertDescription>
                A visita que gerou este cadastro foi direta (sem link marcado nem referrer). A fonte{" "}
                <strong>{sourceLabel}</strong> vem de uma visita anterior deste navegador, dentro da
                janela de 30 dias.
              </AlertDescription>
            </Alert>
          )}
          <DefinitionList campos={detalhes} vazioTexto="Sem dados de rastreamento." />
          {touches.length > 0 && (
            <div className="border-t border-line-subtle pt-3">
              <p className="mb-2 text-xs font-medium text-fg-secondary">
                Jornada até a conversão · {touches.length === 1 ? "1 visita" : `${touches.length} visitas`}
                {touches.length >= 10 && " (máximo registrado)"}
              </p>
              <ol className="space-y-1.5">
                {touches.map((t, i) => {
                  const o = origemDaSessao(t);
                  const conversao = i === touches.length - 1;
                  const path = (t.landing_page ?? "").split("?")[0] || "/";
                  return (
                    <li key={i} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="w-20 shrink-0 tabular-nums text-fg-tertiary">
                        {touchDataLabel(t.timestamp)}
                      </span>
                      <span className="shrink-0 font-medium text-fg-primary">{o.label}</span>
                      {o.tagged && <Badge variant="info">link marcado</Badge>}
                      {conversao && <Badge variant="neutral">conversão</Badge>}
                      <span className="min-w-0 basis-full truncate pl-[88px] text-fg-tertiary">{path}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
