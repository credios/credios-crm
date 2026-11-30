import { redirect } from "next/navigation";

import { CONFIG_PAGINA_INICIAL } from "@/components/configuracoes/nav-itens";

// Sem página-índice: a navegação interna é o índice, e Configurações abre em
// Usuários (plano de design, decisão 17).
export default function ConfiguracoesIndexPage() {
  redirect(CONFIG_PAGINA_INICIAL);
}
