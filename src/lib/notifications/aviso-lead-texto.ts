// Montagem das variáveis do modelo `aviso_lead_consultor` (aprovado na Meta).
// Puro — testável. O modelo diz:
//   "Olá, {{1}}! Um lead {{2}} entrou no funil e está com você.
//    Nome: {{3}} / Crédito pedido: {{4}} / Imóvel: {{5}} ..."  + botão "Abrir no CRM".

import { ehPerfilA, type PerfilA } from "@/lib/leads/perfil";

/** Variável de modelo não aceita quebra de linha, tab nem espaços em sequência. */
export function variavelLimpa(v: string, max = 60): string {
  const limpo = v.replace(/\s+/g, " ").trim().slice(0, max);
  return limpo || "não informado";
}

const reais = (centavos: number | null) =>
  centavos == null
    ? "não informado"
    : `R$ ${Math.round(centavos / 100).toLocaleString("pt-BR")}`;

export function variaveisDoAviso(input: {
  consultorNome: string;
  perfil: PerfilA;
  leadNome: string;
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
}): string[] {
  return [
    variavelLimpa(input.consultorNome.split(/\s+/)[0] ?? input.consultorNome),
    input.perfil,
    variavelLimpa(input.leadNome),
    reais(input.valorCreditoCentavos),
    reais(input.valorImovelCentavos),
  ];
}

// ── Modelo `aviso_reuniao_consultor` ──
//   "Olá, {{1}}! Uma reunião foi {{2}} e está na sua agenda.
//    Cliente: {{3}} / Quando: {{4}} (horário de Brasília) / Telefone: {{5}}
//    Crédito pedido: {{6}} / Imóvel: {{7}} / Link da reunião: {{8}}" + botão "Abrir no CRM".

const fmtQuando = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function situacaoDaReuniao(remarcada: boolean, marcadaPor: string | null): string {
  // A equipe mexeu: só chega a quem não foi o autor da mudança.
  if (marcadaPor === "equipe" || marcadaPor === "consultor") {
    return remarcada ? "com novo horário, mudado pela equipe" : "marcada pela equipe";
  }
  if (remarcada) return "remarcada pelo cliente com a Heloísa";
  return marcadaPor === "site" ? "marcada pelo cliente no site" : "marcada pelo cliente com a Heloísa";
}

export function variaveisDaReuniao(input: {
  consultorNome: string;
  situacao: string;
  leadNome: string;
  perfil: string | null;
  produto: string;
  inicio: Date;
  telefone: string;
  valorCreditoCentavos: number | null;
  valorImovelCentavos: number | null;
  tipoImovel: string | null;
  cidade: string | null;
  estado: string | null;
  meetLink: string | null;
  porTelefone?: boolean;
}): string[] {
  const p = fmtQuando.formatToParts(input.inicio);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const marca =
    input.produto === "CONDOMINIO"
      ? " (condomínio)"
      : ehPerfilA(input.perfil)
        ? ` (lead ${input.perfil})`
        : "";
  const local = [input.cidade, input.estado].filter(Boolean).join("/");
  const imovel = [
    input.valorImovelCentavos == null ? null : reais(input.valorImovelCentavos),
    input.tipoImovel,
    local || null,
  ]
    .filter(Boolean)
    .join(" · ");
  return [
    variavelLimpa(input.consultorNome.split(/\s+/)[0] ?? input.consultorNome),
    variavelLimpa(input.situacao),
    variavelLimpa(`${input.leadNome}${marca}`, 80),
    `${g("weekday")}, ${g("day")}/${g("month")} às ${g("hour")}:${g("minute")}`,
    variavelLimpa(input.telefone),
    reais(input.valorCreditoCentavos),
    variavelLimpa(imovel, 100),
    variavelLimpa(
      input.porTelefone
        ? "por TELEFONE: o cliente pediu ligação, é você quem liga"
        : (input.meetLink ?? "sem link (ver o convite na agenda)"),
      100,
    ),
  ];
}
