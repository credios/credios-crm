/**
 * Chave interna de um status criado pelo admin. A pessoa só digita o nome; a
 * chave (a mesma que a API exige: `^[a-z][a-z0-9_]*$`, de 2 a 50 letras) é
 * gerada a partir dele e nunca aparece na tela (auditoria de UX, 6.1).
 */
export function chaveDoStatus(nome: string, existentes: readonly string[] = []): string {
  let base = nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  // Nome só com símbolos, ou começando por número ("1º contato"): a API
  // exige começar com letra e ter pelo menos 2 caracteres.
  if (!base) base = "status";
  else if (!/^[a-z]/.test(base) || base.length < 2) base = `status_${base}`;
  base = base.slice(0, 50).replace(/_+$/g, "");

  const usadas = new Set(existentes);
  if (!usadas.has(base)) return base;
  for (let n = 2; ; n++) {
    const sufixo = `_${n}`;
    const candidata = base.slice(0, 50 - sufixo.length).replace(/_+$/g, "") + sufixo;
    if (!usadas.has(candidata)) return candidata;
  }
}
