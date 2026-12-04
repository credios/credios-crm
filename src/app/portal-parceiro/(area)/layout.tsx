import { CabecalhoPortal } from "@/components/portal-parceiro/cabecalho";
import { CREDIOS } from "@/lib/portal-parceiro/contrato/modelo";
import { precisaAssinarContrato } from "@/lib/portal-parceiro/contrato/servico";
import { exigirParceiro } from "@/lib/portal-parceiro/sessao";
import { podeSimularCondominio } from "@/lib/portal-parceiro/simulacoes";

// Área logada do parceiro. `exigirParceiro` também roda em cada página — o
// layout não é barreira suficiente sozinho (pode ser reaproveitado do cache).
export default async function AreaLayout({ children }: { children: React.ReactNode }) {
  const sessao = await exigirParceiro();
  // Sem contrato assinado, o menu mostra só Contrato e Perfil: as outras abas
  // apenas redirecionavam pro contrato, sem dizer por quê.
  const contratoPendente = await precisaAssinarContrato(
    sessao.parceiroId,
    sessao.produtosHabilitados,
  );
  return (
    <>
      <CabecalhoPortal
        parceiroNome={sessao.parceiroNome}
        simular={podeSimularCondominio(sessao)}
        contratoPendente={contratoPendente}
      />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:py-8">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs text-muted-foreground">
        Dúvidas sobre o portal, uma indicação ou uma comissão? Escreva para{" "}
        <a href={`mailto:${CREDIOS.emailParcerias}`} className="text-primary hover:underline">
          {CREDIOS.emailParcerias}
        </a>
        .
      </footer>
    </>
  );
}
