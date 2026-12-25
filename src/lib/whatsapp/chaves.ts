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
 * Heloísa calada quando o consultor já falou com o cliente (owner, 24/12/2026).
 * Desligada até o teste com os telefones da equipe: enquanto isso vale o
 * comportamento anterior — ela responde só dúvidas gerais, no máximo uma vez a
 * cada 3 horas, e avisa o consultor.
 */
export function heloisaCedeVez(telefone: string): boolean {
  return chaveLigadaPara(process.env.HELOISA_CEDE_VEZ, telefone);
}
