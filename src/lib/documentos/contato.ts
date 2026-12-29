// Telefone e e-mail do cônjuge: leitura do que o cliente escreveu e o jeito de
// mostrar de volta. Puro (página do cliente e servidor): tests/contato-conjuge.test.ts.

/**
 * Celular brasileiro em E.164, ou null. Só celular com DDD: é o que o cadastro
 * dos bancos aceita. Número fora do padrão o consultor põe na ficha.
 */
export function lerCelular(texto: string | null | undefined): string | null {
  let d = (texto ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
  return /^[1-9][1-9]9\d{8}$/.test(d) ? `+55${d}` : null;
}

export function lerEmail(texto: string | null | undefined): string | null {
  const e = (texto ?? "").trim().toLowerCase();
  return e.length <= 120 && /^[a-z0-9][\w.+-]*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) && !e.includes("..") ? e : null;
}

/**
 * O que a página mostra de volta. O link pode ser repassado, e o contato é de
 * outra pessoa: só o suficiente para o cliente reconhecer.
 */
export function mascararCelular(numero: string | null | undefined): string | null {
  const d = (numero ?? "").replace(/\D/g, "");
  if (d.length < 8) return null;
  const nacional = d.length >= 12 && d.startsWith("55") ? d.slice(2) : d;
  return `(${nacional.slice(0, 2)}) •••••-${d.slice(-4)}`;
}

export function mascararEmail(email: string | null | undefined): string | null {
  const [nome, dominio] = (email ?? "").trim().split("@");
  return nome && dominio ? `${nome.slice(0, 2)}•••@${dominio}` : null;
}

/** O que a IA diz que leu só vale se o cliente escreveu mesmo aquilo. */
export function contatoDitoPeloCliente(
  lido: { telefone: string; email: string },
  doCliente: string,
  dele: { whatsapp?: string | null; email?: string | null },
): { telefone: string | null; email: string | null } {
  const telefone = lerCelular(lido.telefone);
  const email = lerEmail(lido.email);
  const digitos = doCliente.replace(/\D/g, "");
  const final = (n: string | null | undefined) => (n ?? "").replace(/\D/g, "").slice(-8);
  return {
    telefone: telefone && digitos.includes(final(telefone)) && final(telefone) !== final(dele.whatsapp) ? telefone : null,
    email: email && doCliente.toLowerCase().includes(email) && email !== dele.email?.trim().toLowerCase() ? email : null,
  };
}
