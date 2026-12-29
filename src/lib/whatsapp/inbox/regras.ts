// Regras puras da caixa de entrada do WhatsApp (/admin/whatsapp). Sem banco:
// testadas em tests/whatsapp-inbox.test.ts.

/** O Meta só aceita texto livre até 24h depois da última mensagem do cliente. */
export const JANELA_24H_MS = 24 * 60 * 60 * 1000;

/** "Esperando resposta" só conta mensagem do cliente dos últimos 7 dias. */
export const ESPERANDO_JANELA_MS = 7 * 24 * 60 * 60 * 1000;

/** Resposta automática para número sem cadastro: no máximo uma a cada 24h. */
export const AUTO_RESPOSTA_INTERVALO_MS = 24 * 60 * 60 * 1000;

/**
 * Se alguém da equipe respondeu esse número nos últimos 7 dias, a resposta
 * automática ("não localizei seu cadastro") não sai: a conversa já é com gente.
 */
export const AUTO_RESPOSTA_SILENCIO_APOS_EQUIPE_MS = 7 * 24 * 60 * 60 * 1000;

/** Limite do Meta para uma mensagem de texto. */
export const LIMITE_TEXTO = 4096;

/**
 * Chave da conversa: os últimos 8 dígitos do telefone — a mesma régua com que
 * a Heloísa acha o lead (acharLead). Assim o "9" a mais ou a menos dos
 * celulares brasileiros não separa a pessoa em duas conversas. Espelho em SQL:
 * `public.wa_chave` (migration 0063).
 */
export function chaveWhatsapp(telefone: string | null | undefined): string | null {
  const digitos = (telefone ?? "").replace(/[^0-9]/g, "");
  return digitos.length >= 8 ? digitos.slice(-8) : null;
}

export function ehChaveValida(chave: string | null | undefined): chave is string {
  return typeof chave === "string" && /^[0-9]{8}$/.test(chave);
}

/** Momento em que a janela de 24h fecha (null = o cliente nunca escreveu). */
export function janelaFechaEm(ultimaEntradaEm: Date | null): Date | null {
  return ultimaEntradaEm ? new Date(ultimaEntradaEm.getTime() + JANELA_24H_MS) : null;
}

export function janelaAberta(ultimaEntradaEm: Date | null, agora: Date = new Date()): boolean {
  const fecha = janelaFechaEm(ultimaEntradaEm);
  return !!fecha && fecha.getTime() > agora.getTime();
}

/**
 * A conversa espera resposta: a última mensagem do cliente (dos últimos 7
 * dias) veio depois da última resposta (da Heloísa, de alguém da equipe pelo
 * número ou por ligação/e-mail/reunião registrados), de quem a deu como
 * resolvida e de quem a arquivou. A resposta automática a número sem cadastro
 * não conta. Em conversa de parceiro, `ultimaEntradaEm` é a última mensagem que
 * a Heloísa ainda não tratou, ou quando ela passou a conversa para a equipe.
 */
export function estaEsperando(
  c: {
    ultimaEntradaEm: Date | null;
    ultimaRespostaEm: Date | null;
    resolvidaEm: Date | null;
    arquivadaEm?: Date | null;
  },
  agora: Date = new Date(),
): boolean {
  if (!c.ultimaEntradaEm) return false;
  if (agora.getTime() - c.ultimaEntradaEm.getTime() > ESPERANDO_JANELA_MS) return false;
  const depois = Math.max(
    c.ultimaRespostaEm?.getTime() ?? -Infinity,
    c.resolvidaEm?.getTime() ?? -Infinity,
    c.arquivadaEm?.getTime() ?? -Infinity,
  );
  return c.ultimaEntradaEm.getTime() > depois;
}

/**
 * Arquivada: alguém arquivou e o cliente não escreveu depois disso (mensagem
 * nova do cliente devolve a conversa à lista, como no WhatsApp).
 */
export function estaArquivada(c: { arquivadaEm: Date | null; ultimaEntradaEm: Date | null }): boolean {
  if (!c.arquivadaEm) return false;
  return !c.ultimaEntradaEm || c.ultimaEntradaEm.getTime() <= c.arquivadaEm.getTime();
}

/**
 * Pode sair a resposta automática para número sem cadastro? Uma a cada 24h, e
 * nunca quando a equipe respondeu esse número nos últimos 7 dias.
 */
export function podeResponderAutomatico(
  c: { autoRespostaEm: Date | null; ultimaRespostaEquipeEm: Date | null },
  agora: Date = new Date(),
): boolean {
  const t = agora.getTime();
  if (c.ultimaRespostaEquipeEm && t - c.ultimaRespostaEquipeEm.getTime() < AUTO_RESPOSTA_SILENCIO_APOS_EQUIPE_MS) {
    return false;
  }
  if (c.autoRespostaEm && t - c.autoRespostaEm.getTime() < AUTO_RESPOSTA_INTERVALO_MS) return false;
  return true;
}

// Foto/PDF de lead chega com um marcador para a Heloísa ("📎 [o cliente enviou
// uma foto, já salva nos documentos do lead]: legenda"). Na tela o arquivo
// aparece de verdade, então só a legenda fica.
// O que a equipe manda pela caixa tem o seu ("📎 [arquivo enviado: Nome.pdf]"),
// porque a aba Conversa da ficha só mostra texto.
const MARCADOR_MIDIA = /^📎 \[(?:o cliente enviou (?:uma foto|um arquivo)|arquivo enviado: )[^\]]*\](?::\s*)?/u;

/** Texto gravado no lead quando a equipe manda um arquivo pela caixa. */
export function marcadorDeAnexo(nome: string, legenda: string): string {
  const marcador = `📎 [arquivo enviado: ${nome.replace(/[[\]]/g, "")}]`;
  return legenda ? `${marcador}: ${legenda}` : marcador;
}

/** Legenda de mensagem com arquivo, sem o marcador. */
export function legendaSemMarcador(conteudo: string | null | undefined): string | null {
  if (!conteudo) return null;
  const t = conteudo.replace(MARCADOR_MIDIA, "").trim();
  return t || null;
}

/** Uma linha para a lista de conversas. */
export function previaMensagem(
  conteudo: string | null | undefined,
  midiaMime: string | null | undefined,
): string {
  if (midiaMime) {
    const rotulo = midiaMime === "application/pdf" ? "📄 PDF" : "📷 Foto";
    const legenda = legendaSemMarcador(conteudo);
    return legenda ? `${rotulo} · ${legenda.replace(/\s+/g, " ").slice(0, 120)}` : rotulo;
  }
  return (conteudo ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
}

/**
 * Número do LEAD para o Meta: só dígitos, com DDI. Escrito sem "+" e com 10 ou
 * 11 dígitos é número brasileiro salvo sem o 55 — ganha o 55 (sem isso o Meta
 * leria o DDD como país). Número que veio do próprio WhatsApp (wa_id) vai como
 * chegou, sem passar por aqui.
 */
export function destinoMeta(telefone: string | null | undefined): string | null {
  const bruto = (telefone ?? "").trim();
  const d = bruto.replace(/[^0-9]/g, "");
  if (d.length < 8) return null;
  if (!bruto.startsWith("+") && (d.length === 10 || d.length === 11)) return `55${d}`;
  return d;
}

/** Texto pronto para enviar (sem espaço sobrando) ou null se não serve. */
export function normalizarTexto(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const t = texto.replace(/\r\n/g, "\n").trim();
  if (!t || t.length > LIMITE_TEXTO) return null;
  return t;
}

/** Erro do Meta no envio → frase para a tela. */
export function motivoFalhaEnvio(erro: { status: number; corpo?: string | null }): string {
  const corpo = erro.corpo ?? "";
  const codigo = /"code"\s*:\s*(\d+)/.exec(corpo)?.[1];
  if (codigo === "131047") return "O Meta recusou: já passaram 24h da última mensagem do cliente.";
  if (codigo === "131026") return "O Meta recusou: esse número não pode receber mensagens.";
  if (codigo === "131056") return "Muitas mensagens seguidas para esse número. Espere um pouco e tente de novo.";
  if (codigo === "131053") return "O WhatsApp não conseguiu ler esse arquivo. Tente outro formato.";
  if (codigo === "190" || erro.status === 401) return "O acesso do CRM ao WhatsApp expirou. Avise o suporte.";
  if (erro.status === 0) return "Não foi possível falar com o WhatsApp. Confira a internet e tente de novo.";
  return "O WhatsApp não aceitou a mensagem. Tente de novo em instantes.";
}

/** O erro que o Meta manda depois do envio ("131047 — Re-engagement message…"), em português. */
export function motivoFalhaEntrega(erro: string | null, pelaHeloisa = false): string | null {
  if (!erro?.startsWith("131047")) return erro;
  const motivo = "Não foi entregue: para o WhatsApp, já passaram 24 horas da última mensagem do cliente.";
  return pelaHeloisa ? motivo : `${motivo} Mande pelo celular, que não tem essa trava.`;
}

// Como o Postgres escreve timestamptz em texto (DateStyle ISO): sem perder os
// microssegundos que o Date do JavaScript cortaria.
const TIMESTAMP_PG = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d{1,6})?([+-]\d{2}(:?\d{2})?|Z)?$/;

/** Separa "texto-do-postgres|id" do cursor. Null se veio quebrado. */
export function lerCursor(cursor: string | null | undefined): { em: string; id: string } | null {
  if (!cursor || cursor.length > 120) return null;
  const i = cursor.lastIndexOf("|");
  if (i <= 0) return null;
  const em = cursor.slice(0, i);
  const id = cursor.slice(i + 1);
  if (!/^[0-9a-f-]{8,36}$/.test(id) || !TIMESTAMP_PG.test(em)) return null;
  return { em, id };
}

// ---------------------------------------------------------------------------
// Registro diário na ficha do lead (números acompanhados, owner 07/12/2026):
// o que o consultor manda pelo celular vira UM registro por lead e por dia na
// Atividade da ficha ("3 mensagens enviadas…"), não um por mensagem.

const FUSO = "America/Sao_Paulo";

/** Dia (AAAA-MM-DD) no horário de Brasília. */
export function diaEmBrasilia(em: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(em);
}

function horaEmBrasilia(em: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(em);
}

/**
 * Texto do registro do dia (a ficha já mostra "WhatsApp · <consultor>").
 * `prontas`: nomes das mensagens prontas reconhecidas entre elas.
 */
export function textoEnviosDoDia(
  mensagens: number,
  primeira: Date,
  ultima: Date,
  prontas: string[] = [],
): string {
  const n = Math.max(1, Math.floor(mensagens));
  const de = horaEmBrasilia(primeira);
  const ate = horaEmBrasilia(ultima);
  const base =
    n === 1
      ? `1 mensagem enviada pelo número corporativo, às ${ate}.`
      : de === ate
        ? `${n} mensagens enviadas pelo número corporativo, às ${ate}.`
        : `${n} mensagens enviadas pelo número corporativo, das ${de} às ${ate}.`;
  const nomes = Array.from(new Set(prontas));
  if (nomes.length === 0) return base;
  return `${base} ${nomes.length === 1 ? "Mensagem pronta" : "Mensagens prontas"}: ${nomes.map((x) => `“${x}”`).join(", ")}.`;
}

/**
 * Identificador único do registro do dia (lead + número + dia), gravado em
 * `interacoes.metadata.client_id` — o índice único `uq_interacoes_client_id`
 * (migration 0063) garante um registro só, mesmo com mensagens simultâneas.
 */
export function chaveRegistroDoDia(numero: string, leadId: string, dia: string): string {
  return `wa-dia:${numero}:${leadId}:${dia}`;
}

/**
 * Lead da conversa entre os que têm o mesmo número (últimos 8 dígitos):
 * primeiro os em andamento; entre eles, o do próprio consultor; depois o mais
 * novo. `leads` vem do mais novo para o mais antigo.
 */
export function escolherLeadDaConversa<T extends { ativo: boolean; consultorId: string | null }>(
  leads: T[],
  autorId: string,
): T | null {
  if (leads.length === 0) return null;
  const ativos = leads.filter((l) => l.ativo);
  const pool = ativos.length > 0 ? ativos : leads;
  return pool.find((l) => l.consultorId === autorId) ?? pool[0]!;
}

// ---------------------------------------------------------------------------
// "Respondeu há 3 horas" na Minha mesa: um "ok", um "obrigado" ou um 👍
// encerram a conversa, não pedem resposta (plano de 25/12/2026). "Fechado!" não
// entra: costuma ser o aceite de um valor.

const SO_CORTESIA = new Set(
  (
    "ok okay okey ta tah bom boa certo certinho beleza blz perfeito combinado show joia otimo otima " +
    "entendi entendido obrigado obrigada obg obgd brigado brigada valeu vlw grato grata agradeco " +
    "muito mesmo por tudo de nada igualmente abraco abracos tranquilo maravilha legal pela atencao"
  ).split(" "),
);

/** "Ok, muito obrigado! 🙏" → true. "Ok, e a taxa?" → false. */
export function ehSoCortesia(texto: string | null | undefined): boolean {
  if (!texto?.trim()) return false;
  if (texto.includes("?")) return false;
  const palavras = texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  // Só emoji ou pontuação.
  if (!palavras) return true;
  return palavras.length <= 6 && palavras.every((p) => SO_CORTESIA.has(p));
}
