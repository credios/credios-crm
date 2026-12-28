/** Fora dos componentes de tela: a página (servidor) e os simuladores (navegador) usam os dois. */
export const urlDoPdf = (id: string) => `/api/portal-parceiro/simulacoes/${id}/pdf`;
export const urlDoCadastro = (codigo: string) => `/portal-parceiro/clientes/novo?simulacao=${codigo}`;
