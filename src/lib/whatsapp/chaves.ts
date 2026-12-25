// Chaves de ligar/desligar da Heloísa por variável de ambiente (Vercel).

/** "on" = todos · lista de telefones = só eles (teste) · resto = desligado. */
export function chaveLigadaPara(valor: string | undefined, telefone: string): boolean {
  const v = (valor ?? "").trim();
  if (!v || v === "off") return false;
  if (v === "on") return true;
  const fim = telefone.replace(/\D/g, "").slice(-8);
  return (
    fim.length === 8 &&
    v
      .split(",")
      .map((t) => t.replace(/\D/g, "").slice(-8))
      .includes(fim)
  );
}

/**
 * Heloísa calada quando o consultor já falou com o cliente. Ligada para todos
 * desde 25/12/2026 (owner). HELOISA_CEDE_VEZ=off volta ao comportamento
 * anterior (ela responde só dúvida geral, no máximo uma vez a cada 3 horas); uma
 * lista de telefones limita a esses números.
 */
export function heloisaCedeVez(telefone: string): boolean {
  const v = (process.env.HELOISA_CEDE_VEZ ?? "").trim();
  return !v || chaveLigadaPara(v, telefone);
}
