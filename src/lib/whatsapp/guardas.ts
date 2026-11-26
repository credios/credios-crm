// Checagens determinísticas sobre o texto da conversa — puras, sem banco,
// testadas em tests/heloisa-guardas.test.ts.

function normalizar(texto: string): string {
  return texto.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

const VERBO_CONFIRMA =
  /\b(confirmad[oa]s?|confirmei|agendad[oa]s?|agendei|marcad[oa]s?|marquei|fechad[oa]|combinad[oa]|reservad[oa]|garantid[oa]|ficou (para|pra)|fica (para|pra)|te espero|nos vemos|esta (agendad|marcad|confirmad)|ta (agendad|marcad|confirmad))/;
const DATA_OU_HORA =
  /(\b\d{1,2}\s?(:|h)\s?\d{0,2}\b|\b\d{1,2}\/\d{1,2}\b|\b(segunda|terca|quarta|quinta|sexta|sabado|domingo|amanha|hoje)\b)/;

/**
 * O texto AFIRMA que a reunião está marcada? Usado nas fases de agendamento e
 * remarcação quando a IA NÃO preencheu `agendar` — se afirma, a reunião só
 * existiria na conversa (o cliente entra no Meet e não há ninguém).
 *
 * A trava antiga exigia "reuni" junto de "confirmad" e deixou passar todos os
 * casos reais: "Confirmado: segunda-feira, 02/11 às 08:30", "Fechado, sexta
 * 21/08 às 08:00", "Ficou confirmado sexta-feira… com o nosso consultor".
 */
export function afirmaAgendamento(texto: string): boolean {
  const t = normalizar(texto);
  return VERBO_CONFIRMA.test(t) && DATA_OU_HORA.test(t);
}

/** Botão "Agora não" do template de abertura. */
export function ehOptOut(texto: string): boolean {
  return normalizar(texto.trim()) === "agora nao";
}

/**
 * O cliente quer mexer na reunião já marcada (remarcar/cancelar)? Heurística
 * por palavras-chave — só pra DECIDIR entrar no fluxo; a Heloísa confirma a
 * intenção.
 */
export function querMexerNaReuniao(texto: string): boolean {
  const t = normalizar(texto);
  return /(remarc|reagend|desmarc|cancel|adiar|atras|trocar|outro (horario|dia)|outra hora|mudar (a |o |de )?(hora|horario|dia|reuni)|nao (vou|consigo|posso|poderei|vai) (dar|ir|participar|comparecer|conseguir)|nao vai dar|preciso (mudar|remarcar|cancelar))/.test(
    t,
  );
}
